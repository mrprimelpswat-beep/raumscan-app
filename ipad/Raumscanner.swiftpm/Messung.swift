import ARKit
import CoreImage
import SwiftUI

/// Kamera und LiDAR. Rechnet nichts aus, sondern reicht Tiefenbilder mit genauer Lage an den Messkern weiter.
final class Messung: NSObject, ARSessionDelegate, ARSCNViewDelegate {
    static let geht = ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth)
    /// Das 3D-Netz zeigt beim Scannen, was erfasst ist, und trägt später die Möbel.
    static let netzGeht = ARWorldTrackingConfiguration.supportsSceneReconstruction(.meshWithClassification)
    /// Entsteht erst beim ersten Scan. So hängt der Start der App nicht an der Kamera.
    private(set) lazy var bild: ARSCNView = {
        let v = ARSCNView(frame: .zero)
        v.session.delegate = self; v.delegate = self; v.scene.rootNode.addChildNode(waende); v.scene.rootNode.addChildNode(marken); v.scene.rootNode.addChildNode(streifen); v.rendersContinuously = true
        return v
    }()
    var melde: ([String: Any]) -> Void = { _ in }
    var takt = false { didSet { streifen.isHidden = !(takt && Self.netzGeht); linien.transparency = takt ? 0.3 : 0 } }
    var suchtCode = false
    /// Beim Scannen scharfe Kamerabilder mitgeben, darin sucht der Messkern die Kanten von Türen und Fenstern.
    var scharf = false
    private var bildZuletzt = 0.0, bildLage: simd_float4x4?, vorher: (simd_float4x4, Double)?
    private var feinZuletzt = 0.0
    private var zuletzt = 0.0, codeZuletzt = 0.0, laeuft = false, foto: ((CVPixelBuffer, ARCamera) -> Void)?
    private let arbeit = DispatchQueue(label: "messung", qos: .userInitiated), waende = SCNNode(), marken = SCNNode()
    private var beschaeftigt = false
    private lazy var codes = CIDetector(ofType: CIDetectorTypeQRCode, context: nil, options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])

    /// Apples Raumerkennung läuft auf derselben Kamera mit. Liefert sie keine Tiefenbilder, wird sie nach wenigen Sekunden abgeschaltet und alles geht ohne sie weiter.
    private lazy var plan = Raumplan(bild.session) { [weak self] in self?.melde($0) }
    private var planSeit = 0.0, planStufe = 0, tiefeZuletzt = 0.0, bildstand = 0.0, fein: Feinnetz?

    func start(neu: Bool, netzNeu: Bool, mitPlan: Bool = false) {
        guard ARWorldTrackingConfiguration.isSupported else { return }
        let c = ARWorldTrackingConfiguration()
        c.worldAlignment = .gravity
        c.planeDetection = [.horizontal, .vertical]
        if Self.geht { c.frameSemantics = [.sceneDepth] }
        if Self.netzGeht { c.sceneReconstruction = .meshWithClassification }
        if let f = ARWorldTrackingConfiguration.supportedVideoFormats.filter({ $0.framesPerSecond >= 30 && $0.imageResolution.width <= 1920 }).max(by: { $0.imageResolution.width * $0.imageResolution.height < $1.imageResolution.width * $1.imageResolution.height }) { c.videoFormat = f }
        plan.abbruch(); eigene = c
        bild.session.run(c, options: neu ? [.resetTracking, .removeExistingAnchors] : netzNeu ? [.resetSceneReconstruction] : [])
        laeuft = true; planStufe = 0; versuche = 0; tiefenbilder = 0; ablauf = []; startZeit = CACurrentMediaTime()
        if neu || netzNeu || fein == nil { fein = mitPlan ? Feinnetz() : nil }
        if mitPlan, Raumplan.geht, Self.geht { plan.gestartet = { [weak self] in self?.vermerk("Raumerkennung gestartet"); self?.tiefeAn() }; plan.start(); planStufe = 1; planSeit = CACurrentMediaTime(); tiefeZuletzt = planSeit }
        UIApplication.shared.isIdleTimerDisabled = true
    }

    private var eigene: ARWorldTrackingConfiguration?, versuche = 0, tiefenbilder = 0, ablauf = [String]()
    private func vermerk(_ t: String) { if ablauf.count < 12 { ablauf.append(String(format: "%.1f s: ", CACurrentMediaTime() - startZeit) + t) } }
    private var startZeit = 0.0
    /// Was wirklich gelaufen ist. Steht im Aufmaß, damit sich ein schlechter Scan erklären lässt.
    func technik() -> [String: Any] { ["tiefenbilder": tiefenbilder, "planMeldungen": plan.meldungen, "planWaende": plan.waende, "ablauf": ablauf, "netzVoll": netzVoll, "netzBilder": netzBilder] }
    private var netzBilder = 0, netzVoll = false

    /// Apples Raumerkennung setzt beim Start ihre eigene Kameraeinstellung, und die Tiefe fällt weg. Darum danach Tiefe und Netz wieder einschalten, ohne etwas zurückzusetzen.
    /// Erst mit ihrer Einstellung plus Tiefe, beim zweiten Mal mit der eigenen.
    private func tiefeAn() {
        guard planStufe == 1, laeuft else { return }
        versuche += 1; planSeit = CACurrentMediaTime(); let s = bild.session
        if versuche != 2, let k = s.configuration?.copy() as? ARWorldTrackingConfiguration {
            let fehlte = !k.frameSemantics.contains(.sceneDepth)
            k.frameSemantics.insert(.sceneDepth); if Self.netzGeht { k.sceneReconstruction = .meshWithClassification }
            s.run(k); vermerk("Tiefe eingeschaltet, sie \(fehlte ? "fehlte" : "war an")")
        } else if let c = eigene { s.run(c); vermerk("eigene Kameraeinstellung gesetzt") }
    }
    /// Bekommt die eigene Messung noch Tiefenbilder? Sonst neu einschalten, und erst nach drei Versuchen auf Apples Erkennung verzichten.
    private func wache() {
        guard planStufe == 1 else { return }
        let jetzt = CACurrentMediaTime(); guard jetzt - planSeit > 1.5, jetzt - tiefeZuletzt > 1.2 else { return }
        if versuche < 3 { return tiefeAn() }
        planStufe = 3; plan.abbruch(); if let c = eigene { bild.session.run(c) }
        vermerk("Raumerkennung aus, keine Tiefe"); melde(["art": "ohneplan"])
    }
    /// Raum abschließen. Die Kamera läuft weiter, der nächste Raum liegt im selben Koordinatensystem.
    func planEnde(_ f: @escaping ([String: Any]?) -> Void) { planStufe = 0; plan.ende(f) }

    func halt() {
        plan.abbruch(); planStufe = 0; fein = nil
        if laeuft { bild.session.pause() }
        laeuft = false; takt = false; suchtCode = false; scharf = false
        UIApplication.shared.isIdleTimerDisabled = false
    }

    // MARK: Bilder aus der Kamera

    func session(_ session: ARSession, didUpdate frame: ARFrame) { neuesBild(frame) }
    /// Falls die Raumerkennung die Meldungen der Kamera für sich beansprucht, kommen die Bilder trotzdem über die Anzeige.
    func renderer(_ r: SCNSceneRenderer, updateAtTime time: TimeInterval) { DispatchQueue.main.async { [weak self] in if let self, self.laeuft, let f = self.bild.session.currentFrame { self.neuesBild(f) } } }
    private func neuesBild(_ frame: ARFrame) {
        guard frame.timestamp > bildstand else { return }
        bildstand = frame.timestamp; if frame.sceneDepth != nil { tiefeZuletzt = CACurrentMediaTime(); tiefenbilder += 1 }; wache()
        let ruhig = verwackelt(frame) < 1.6
        if takt { streifen.simdPosition = simd_make_float3(frame.camera.transform.columns.3) }
        if let f = foto { foto = nil; f(frame.capturedImage, frame.camera) }
        if suchtCode, frame.timestamp - codeZuletzt > 0.4, !beschaeftigt {
            codeZuletzt = frame.timestamp; beschaeftigt = true
            let puffer = frame.capturedImage
            arbeit.async { [self] in
                let t = codes?.features(in: CIImage(cvPixelBuffer: puffer)).compactMap { ($0 as? CIQRCodeFeature)?.messageString }.first
                DispatchQueue.main.async { self.beschaeftigt = false; if let t, self.suchtCode { self.melde(["art": "code", "text": t]) } }
            }
        }
        // Das 3D-Bild bekommt zehn Tiefenbilder je Sekunde, der Messkern in der Oberfläche jedes zweite
        guard takt, frame.timestamp - feinZuletzt > 0.095, !beschaeftigt else { return }
        feinZuletzt = frame.timestamp; let melden = frame.timestamp - zuletzt > 0.15
        if melden { zuletzt = frame.timestamp } else if fein == nil || !ruhig { return }
        var m: [String: Any] = ["art": "tiefe", "zeit": frame.timestamp, "M": zahlen(frame.camera.transform), "lage": lage(frame.camera.trackingState), "licht": frame.lightEstimate?.ambientIntensity ?? 1000]
        let r = frame.camera.imageResolution, k = frame.camera.intrinsics
        m["K"] = [k[0][0], k[1][1], k[2][0], k[2][1]].map(Double.init); m["B"] = [r.width, r.height]
        guard case .normal = frame.camera.trackingState, let t = frame.sceneDepth, let g = t.confidenceMap else { if melden { melde(m) }; return }
        beschaeftigt = true
        let tiefe = t.depthMap, farbe = frame.capturedImage, bildNr = melden && ruhig && lohnt(frame) ? UUID().uuidString.lowercased() : nil, netz = ruhig ? fein : nil, M = frame.camera.transform
        arbeit.async { [self] in
            if let n = bildNr, let j = Ablage.jpeg(CIImage(cvPixelBuffer: farbe), 0.85), (try? j.write(to: Ablage.foto(n))) != nil { m["bild"] = n }
            if melden {
                let (d, w, h) = Self.klein(tiefe, g)
                m["w"] = w; m["h"] = h; m["T"] = d.base64EncodedString()
                if let f = Self.farben(farbe, w, h) { m["F"] = f.base64EncodedString() }
                let fertig = m; DispatchQueue.main.async { if self.takt { self.melde(fertig) } }
            }
            if let n = netz { let (T, W, H) = Self.voll(tiefe, g), s = Float(W) / Float(r.width); if W > 0 { n.dazu(tiefe: T, farbe: Self.farben(farbe, W, H).map { [UInt8]($0) } ?? [], w: W, h: H, K: [k[0][0] * s, k[1][1] * s, k[2][0] * s, k[2][1] * s], M: M) } }
            DispatchQueue.main.async { self.beschaeftigt = false }
        }
    }

    /// So viele Bildpunkte verwischt das Bild: Drehung und Bewegung während der Belichtung.
    private func verwackelt(_ f: ARFrame) -> Double {
        defer { vorher = (f.camera.transform, f.timestamp) }
        guard let (v, z) = vorher, f.timestamp > z else { return 99 }
        let (grad, weg) = Self.abstand(v, f.camera.transform), dt = f.timestamp - z
        return (grad + weg / 1.5) / dt * f.camera.exposureDuration * Double(f.camera.intrinsics[0][0])
    }
    private static func abstand(_ a: simd_float4x4, _ b: simd_float4x4) -> (Double, Double) {
        let d = simd_dot(simd_make_float3(a.columns.2), simd_make_float3(b.columns.2)), w = simd_distance(simd_make_float3(a.columns.3), simd_make_float3(b.columns.3))
        return (Double(acos(max(-1, min(1, d)))), Double(w))
    }
    /// Nur neue Blickwinkel, höchstens drei Bilder je Sekunde.
    private func lohnt(_ f: ARFrame) -> Bool {
        guard scharf, f.timestamp - bildZuletzt > 0.33 else { return false }
        if let l = bildLage { let (g, w) = Self.abstand(l, f.camera.transform); if g < 0.12 && w < 0.12 { return false } }
        bildZuletzt = f.timestamp; bildLage = f.camera.transform; return true
    }

    /// Senkrechte Flächen, die ARKit unabhängig vom Messkern gefunden hat: Mitte, Normale, Breite in Planmaßen.
    func flaechen() -> [[String: Double]] {
        (bild.session.currentFrame?.anchors ?? []).compactMap { a in
            guard let e = a as? ARPlaneAnchor, e.alignment == .vertical else { return nil }
            let m = e.transform, c = m * simd_float4(e.center.x, e.center.y, e.center.z, 1), n = simd_make_float3(m.columns.1), l = Double(hypot(n.x, n.z)); guard l > 0.95 else { return nil }
            let w = e.planeExtent.rotationOnYAxis, b = hypot(Double(e.planeExtent.width) * cos(Double(w)), Double(e.planeExtent.height) * sin(Double(w))), quer = abs(m.columns.0.y) < 0.5
            return ["x": Double(c.x), "y": -Double(c.z), "nx": Double(n.x) / l, "ny": -Double(n.z) / l, "b": quer ? b : hypot(Double(e.planeExtent.width) * sin(Double(w)), Double(e.planeExtent.height) * cos(Double(w)))]
        }
    }

    /// Je 2 × 2 Messpunkte einer in Millimetern: nur wenn alle vier sicher sind und zusammenpassen. 1 = unsicher, 0 = nichts bis 5 m.
    static func klein(_ tiefe: CVPixelBuffer, _ guete: CVPixelBuffer) -> (Data, Int, Int) {
        CVPixelBufferLockBaseAddress(tiefe, .readOnly); CVPixelBufferLockBaseAddress(guete, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(tiefe, .readOnly); CVPixelBufferUnlockBaseAddress(guete, .readOnly) }
        let w = CVPixelBufferGetWidth(tiefe), h = CVPixelBufferGetHeight(tiefe), zt = CVPixelBufferGetBytesPerRow(tiefe) / 4, zg = CVPixelBufferGetBytesPerRow(guete)
        guard let t = CVPixelBufferGetBaseAddress(tiefe)?.assumingMemoryBound(to: Float32.self), let g = CVPixelBufferGetBaseAddress(guete)?.assumingMemoryBound(to: UInt8.self) else { return (Data(), 0, 0) }
        var a = [UInt16](repeating: 1, count: (w / 2) * (h / 2))
        for y in 0..<(h / 2) {
            for x in 0..<(w / 2) {
                var s: Float = 0, lo = Float.infinity, hi: Float = 0, sicher = true
                for (dx, dy) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
                    let v = t[(2 * y + dy) * zt + 2 * x + dx]
                    if !v.isFinite || g[(2 * y + dy) * zg + 2 * x + dx] < 2 { sicher = false }
                    s += v; lo = min(lo, v); hi = max(hi, v)
                }
                if lo > 4.8 { a[y * (w / 2) + x] = 0 } else if sicher, hi - lo < 0.03 * lo + 0.01 { a[y * (w / 2) + x] = UInt16(max(2, min(65000, s * 250))) }
            }
        }
        return (a.withUnsafeBufferPointer { Data(buffer: $0) }, w / 2, h / 2)
    }

    /// Alle Messpunkte in Metern für das feine Netz, 0 = unsicher.
    static func voll(_ tiefe: CVPixelBuffer, _ guete: CVPixelBuffer) -> ([Float], Int, Int) {
        CVPixelBufferLockBaseAddress(tiefe, .readOnly); CVPixelBufferLockBaseAddress(guete, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(tiefe, .readOnly); CVPixelBufferUnlockBaseAddress(guete, .readOnly) }
        let w = CVPixelBufferGetWidth(tiefe), h = CVPixelBufferGetHeight(tiefe), zt = CVPixelBufferGetBytesPerRow(tiefe) / 4, zg = CVPixelBufferGetBytesPerRow(guete)
        guard let t = CVPixelBufferGetBaseAddress(tiefe)?.assumingMemoryBound(to: Float32.self), let g = CVPixelBufferGetBaseAddress(guete)?.assumingMemoryBound(to: UInt8.self) else { return ([], 0, 0) }
        var a = [Float](repeating: 0, count: w * h)
        for y in 0..<h { for x in 0..<w { let v = t[y * zt + x], s = g[y * zg + x]; if v.isFinite, s >= 2 || (s == 1 && v < 2) { a[y * w + x] = v } } }
        return (a, w, h)
    }

    /// Je Tiefenpunkt eine Farbe (RGB) aus dem Kamerabild.
    static func farben(_ b: CVPixelBuffer, _ w: Int, _ h: Int) -> Data? {
        guard w > 0, CVPixelBufferGetPlaneCount(b) == 2 else { return nil }
        CVPixelBufferLockBaseAddress(b, .readOnly); defer { CVPixelBufferUnlockBaseAddress(b, .readOnly) }
        guard let y = CVPixelBufferGetBaseAddressOfPlane(b, 0)?.assumingMemoryBound(to: UInt8.self), let c = CVPixelBufferGetBaseAddressOfPlane(b, 1)?.assumingMemoryBound(to: UInt8.self) else { return nil }
        let zy = CVPixelBufferGetBytesPerRowOfPlane(b, 0), zc = CVPixelBufferGetBytesPerRowOfPlane(b, 1), W = CVPixelBufferGetWidth(b), H = CVPixelBufferGetHeight(b)
        var a = [UInt8](repeating: 0, count: w * h * 3)
        for j in 0..<h {
            let v = (2 * j + 1) * H / (2 * h)
            for i in 0..<w {
                let u = (2 * i + 1) * W / (2 * w), l = Float(y[v * zy + u]), k = (v / 2) * zc + (u / 2) * 2, cb = Float(c[k]) - 128, cr = Float(c[k + 1]) - 128, q = 3 * (j * w + i)
                a[q] = UInt8(max(0, min(255, l + 1.402 * cr))); a[q + 1] = UInt8(max(0, min(255, l - 0.344 * cb - 0.714 * cr))); a[q + 2] = UInt8(max(0, min(255, l + 1.772 * cb)))
            }
        }
        return Data(a)
    }

    // MARK: 3D-Netz: Erfasstes deckt die pinken Streifen ab

    /// Was gerade angezielt ist, leuchtet orange: weder „fertig“ noch „fehlt“.
    static let gewaehlt = UIColor(red: 1, green: 0.72, blue: 0.1, alpha: 1)
    /// Leuchtendes Pink kommt in Wohnungen und im Rohbau praktisch nicht vor.
    static let fehlt = UIColor(red: 1, green: 0.13, blue: 0.62, alpha: 1)
    private lazy var streifen: SCNNode = {
        let bild = UIGraphicsImageRenderer(size: CGSize(width: 64, height: 64)).image { k in
            UIColor(red: 0.16, green: 0.02, blue: 0.1, alpha: 0.55).setFill(); k.fill(CGRect(x: 0, y: 0, width: 64, height: 64)) // dunkler Grund, damit Pink auch auf weißen Wänden leuchtet
            Self.fehlt.setFill()
            for x in [-64, 0, 64] { let p = UIBezierPath(); p.move(to: CGPoint(x: x, y: 64)); p.addLine(to: CGPoint(x: x + 64, y: 0)); p.addLine(to: CGPoint(x: x + 96, y: 0)); p.addLine(to: CGPoint(x: x + 32, y: 64)); p.close(); p.fill() }
        }
        let g = SCNBox(width: 24, height: 24, length: 24, chamferRadius: 0), m = SCNMaterial()
        m.diffuse.contents = bild; m.diffuse.wrapS = .repeat; m.diffuse.wrapT = .repeat; m.diffuse.contentsTransform = SCNMatrix4MakeScale(14, 14, 1)
        m.lightingModel = .constant; m.cullMode = .front; m.transparency = 0.72; m.writesToDepthBuffer = false
        g.materials = [m]; let n = SCNNode(geometry: g); n.renderingOrder = 10; n.isHidden = true
        return n
    }()
    private let maske: SCNMaterial = { let m = SCNMaterial(); m.colorBufferWriteMask = []; m.lightingModel = .constant; m.isDoubleSided = true; return m }()
    private let linien: SCNMaterial = { let m = SCNMaterial(); m.diffuse.contents = UIColor(red: 0.37, green: 0.83, blue: 0.69, alpha: 1); m.transparency = 0; m.fillMode = .lines; m.lightingModel = .constant; m.isDoubleSided = true; m.writesToDepthBuffer = false; return m }()

    func renderer(_ r: SCNSceneRenderer, didAdd n: SCNNode, for a: ARAnchor) { netzTeil(n, a) }
    func renderer(_ r: SCNSceneRenderer, didUpdate n: SCNNode, for a: ARAnchor) { netzTeil(n, a) }
    private func netzTeil(_ n: SCNNode, _ a: ARAnchor) {
        guard let a = a as? ARMeshAnchor else { return }
        let v = a.geometry.vertices, f = a.geometry.faces
        func form(_ m: SCNMaterial) -> SCNGeometry {
            let g = SCNGeometry(sources: [SCNGeometrySource(buffer: v.buffer, vertexFormat: v.format, semantic: .vertex, vertexCount: v.count, dataOffset: v.offset, dataStride: v.stride)],
                                elements: [SCNGeometryElement(buffer: f.buffer, primitiveType: .triangles, primitiveCount: f.count, bytesPerIndex: f.bytesPerIndex)])
            g.materials = [m]; return g
        }
        if n.childNodes.count < 2 { let x = SCNNode(), y = SCNNode(); x.renderingOrder = -10; y.renderingOrder = 5; n.addChildNode(x); n.addChildNode(y) }
        n.childNodes[0].geometry = form(maske); n.childNodes[1].geometry = form(linien)
    }

    /// Alle Netzteile in einer Datei: "RN1", Zahl der Ecken und Dreiecke, Ecken in Weltmaß, Dreiecke, Klasse je Dreieck.
    func netz(nach u: URL, _ fertig: @escaping (Int) -> Void) {
        if let f = fein, laeuft {
            fein = nil; netzBilder = f.bilder; netzVoll = f.voll
            return arbeit.async {
                if f.bilder > 20, !f.voll {
                    let n = f.vereinfacht(Feinnetz.ohneKruemel(f.netz()))
                    if n.dreiecke.count > 3000, (try? Feinnetz.datei(n).write(to: u, options: .atomic)) != nil { return DispatchQueue.main.async { fertig(n.dreiecke.count / 3) } }
                }
                DispatchQueue.main.async { self.netz(nach: u, fertig) } // zu großer Raum oder zu wenig Bilder: das Netz von ARKit nehmen
            }
        }
        let teile = laeuft ? (bild.session.currentFrame?.anchors.compactMap { $0 as? ARMeshAnchor } ?? []) : []
        guard !teile.isEmpty else { return fertig(0) }
        arbeit.async {
            var ecken = [Float](), dreiecke = [UInt32](), klassen = [UInt8]()
            for a in teile {
                let v = a.geometry.vertices, f = a.geometry.faces, k = a.geometry.classification, ab = UInt32(ecken.count / 3), M = a.transform
                for i in 0..<v.count {
                    let q = v.buffer.contents().advanced(by: v.offset + v.stride * i).assumingMemoryBound(to: Float.self), p = M * simd_float4(q[0], q[1], q[2], 1)
                    ecken.append(p.x); ecken.append(p.y); ecken.append(p.z)
                }
                for i in 0..<(f.count * f.indexCountPerPrimitive) {
                    let q = f.buffer.contents().advanced(by: i * f.bytesPerIndex)
                    dreiecke.append(ab + (f.bytesPerIndex == 4 ? q.assumingMemoryBound(to: UInt32.self).pointee : UInt32(q.assumingMemoryBound(to: UInt16.self).pointee)))
                }
                for i in 0..<f.count { klassen.append(k.map { $0.buffer.contents().advanced(by: $0.offset + $0.stride * i).assumingMemoryBound(to: UInt8.self).pointee } ?? 0) }
            }
            var d = Data()
            [UInt32(0x00314e52), UInt32(ecken.count / 3), UInt32(dreiecke.count / 3)].withUnsafeBytes { d.append(contentsOf: $0) }
            ecken.withUnsafeBytes { d.append(contentsOf: $0) }; dreiecke.withUnsafeBytes { d.append(contentsOf: $0) }; d.append(contentsOf: klassen)
            let ok = (try? d.write(to: u, options: .atomic)) != nil, n = ok ? dreiecke.count / 3 : 0
            DispatchQueue.main.async { fertig(n) }
        }
    }

    private func lage(_ s: ARCamera.TrackingState) -> String {
        switch s {
        case .normal: return "gut"
        case .notAvailable: return "start"
        case .limited(let g):
            switch g {
            case .initializing: return "start"
            case .relocalizing: return "sucht"
            case .excessiveMotion: return "schnell"
            case .insufficientFeatures: return "leer"
            @unknown default: return "schlecht"
            }
        }
    }

    private func zahlen(_ m: simd_float4x4) -> [Double] { [m.columns.0, m.columns.1, m.columns.2, m.columns.3].flatMap { [Double($0.x), Double($0.y), Double($0.z), Double($0.w)] } }

    func session(_ session: ARSession, didFailWithError error: Error) {
        let e = error as NSError
        melde(["art": "fehler", "text": e.code == ARError.cameraUnauthorized.rawValue ? "kamera" : e.localizedDescription])
    }
    func sessionWasInterrupted(_ session: ARSession) { melde(["art": "unterbrochen"]) }
    func sessionShouldAttemptRelocalization(_ session: ARSession) -> Bool { true }

    /// Ein scharfes Foto mit seiner Lage. Die Drehung legt der Messkern fest, damit Bild und Rechnung zusammenpassen.
    func fotografiere(_ fertig: @escaping ([String: Any]?) -> Void) {
        guard laeuft else { return fertig(nil) }
        foto = { [self] puffer, k in
            let i = k.intrinsics, M = zahlen(k.transform), r = k.imageResolution
            arbeit.async {
                let id = UUID().uuidString.lowercased(), ci = CIImage(cvPixelBuffer: puffer)
                let ok = Ablage.jpeg(ci, 0.9).map { (try? $0.write(to: Ablage.foto(id))) != nil } ?? false
                DispatchQueue.main.async { fertig(ok ? ["id": id, "M": M, "K": [i[0][0], i[1][1], i[2][0], i[2][1]].map(Double.init), "B": [r.width, r.height]] : nil) }
            }
        }
    }

    // MARK: Gefundene Wände ins Kamerabild zeichnen

    func zeichne(_ d: [String: Any]) {
        waende.childNodes.forEach { $0.removeFromParentNode() }
        if let f = d["fang"] as? [Double], f.count == 4 { // hier rastet „Ecke setzen“ ein
            let k = SCNSphere(radius: 0.03); k.firstMaterial?.diffuse.contents = Self.gewaehlt; k.firstMaterial?.lightingModel = .constant; k.firstMaterial?.readsFromDepthBuffer = false
            let n = SCNNode(geometry: k); n.position = SCNVector3(f[0], f[2], -f[1]); n.renderingOrder = 22; waende.addChildNode(n)
        }
        guard let p = d["p"] as? [[Double]], let boden = d["boden"] as? Double, let h = d["h"] as? Double, p.count > 2 else { return }
        let farben = d["farben"] as? [Int] ?? [], ecken = d["ecken"] as? [Int] ?? [], zielW = d["zielW"] as? Int ?? -1, zielE = d["zielE"] as? Int ?? -1
        for i in p.indices {
            let a = p[i], b = p[(i + 1) % p.count], l = hypot(b[0] - a[0], b[1] - a[1])
            guard l > 0.02 else { continue }
            let art = farben.indices.contains(i) ? farben[i] : 0, ziel = i == zielW // 2: noch nicht bestätigt, darum nur dünn und blass
            let farbe = ziel ? Self.gewaehlt : art == 1 ? UIColor(red: 0.2, green: 0.85, blue: 0.62, alpha: 1) : art == 2 ? UIColor(white: 1, alpha: 0.45) : Self.fehlt, dick = ziel ? 0.028 : art == 2 ? 0.005 : 0.012
            for y in [boden, boden + h] { waende.addChildNode(stab(l, farbe, waagerecht: true, x: (a[0] + b[0]) / 2, y: y, z: -(a[1] + b[1]) / 2, w: atan2(b[1] - a[1], b[0] - a[0]), dick: dick)) }
            let fest = (d["fest"] as? [[Double]] ?? []).contains { hypot($0[0] - a[0], $0[1] - a[1]) < 0.01 } // von Hand gesetzt: weiß
            let fehlt = art != 2 && ecken.indices.contains(i) && ecken[i] == 0 // diese Ecke ist noch nicht gesehen: dick und pink
            waende.addChildNode(stab(h, i == zielE ? Self.gewaehlt : fest ? .white : fehlt ? Self.fehlt : ziel ? Self.gewaehlt : farbe, waagerecht: false, x: a[0], y: boden + h / 2, z: -a[1], w: 0, dick: i == zielE || fehlt ? 0.04 : fest ? 0.025 : dick))
        }
    }
    /// Von Hand gesetzte Wandpunkte. Der gerade angezielte ist größer und pink, er lässt sich löschen.
    func punkte(_ L: [[Double]], an: Int = -1) {
        marken.childNodes.forEach { $0.removeFromParentNode() }
        for (i, q) in L.enumerated() where q.count == 3 {
            let k = SCNSphere(radius: i == an ? 0.05 : 0.035); k.firstMaterial?.diffuse.contents = i == an ? Self.fehlt : UIColor.white; k.firstMaterial?.lightingModel = .constant; k.firstMaterial?.readsFromDepthBuffer = false
            let n = SCNNode(geometry: k); n.position = SCNVector3(q[0], q[2], -q[1]); n.renderingOrder = 21; marken.addChildNode(n)
        }
    }

    private func stab(_ l: Double, _ f: UIColor, waagerecht: Bool, x: Double, y: Double, z: Double, w: Double, dick: Double = 0.012) -> SCNNode {
        let k = SCNBox(width: waagerecht ? l : dick, height: waagerecht ? dick : l, length: dick, chamferRadius: 0)
        k.firstMaterial?.diffuse.contents = f; k.firstMaterial?.lightingModel = .constant; k.firstMaterial?.readsFromDepthBuffer = false
        let n = SCNNode(geometry: k); n.position = SCNVector3(x, y, z); n.eulerAngles.y = Float(w); n.renderingOrder = 20 // über Netz und Streifen
        return n
    }
}

struct Kamerabild: UIViewRepresentable {
    let messung: Messung
    func makeUIView(context: Context) -> ARSCNView { messung.bild }
    func updateUIView(_ v: ARSCNView, context: Context) {}
}
