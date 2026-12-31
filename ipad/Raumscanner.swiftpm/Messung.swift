import ARKit
import CoreImage
import SwiftUI

/// Kamera und LiDAR. Rechnet nichts aus, sondern reicht Tiefenbilder mit genauer Lage an den Messkern weiter.
final class Messung: NSObject, ARSessionDelegate {
    static let geht = ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth)
    /// Entsteht erst beim ersten Scan. So hängt der Start der App nicht an der Kamera.
    private(set) lazy var bild: ARSCNView = {
        let v = ARSCNView(frame: .zero)
        v.session.delegate = self; v.scene.rootNode.addChildNode(waende); v.rendersContinuously = true
        return v
    }()
    var melde: ([String: Any]) -> Void = { _ in }
    var takt = false, suchtCode = false
    private var zuletzt = 0.0, codeZuletzt = 0.0, laeuft = false, foto: ((CVPixelBuffer, ARCamera) -> Void)?
    private let arbeit = DispatchQueue(label: "messung", qos: .userInitiated), waende = SCNNode()
    private var beschaeftigt = false
    private lazy var codes = CIDetector(ofType: CIDetectorTypeQRCode, context: nil, options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])

    func start(neu: Bool) {
        guard ARWorldTrackingConfiguration.isSupported else { return }
        let c = ARWorldTrackingConfiguration()
        c.worldAlignment = .gravity
        c.planeDetection = [.horizontal]
        if Self.geht { c.frameSemantics = [.sceneDepth] }
        if let f = ARWorldTrackingConfiguration.supportedVideoFormats.filter({ $0.framesPerSecond >= 30 && $0.imageResolution.width <= 1920 }).max(by: { $0.imageResolution.width * $0.imageResolution.height < $1.imageResolution.width * $1.imageResolution.height }) { c.videoFormat = f }
        bild.session.run(c, options: neu ? [.resetTracking, .removeExistingAnchors] : [])
        laeuft = true
        UIApplication.shared.isIdleTimerDisabled = true
    }

    func halt() {
        if laeuft { bild.session.pause() }
        laeuft = false; takt = false; suchtCode = false
        UIApplication.shared.isIdleTimerDisabled = false
    }

    // MARK: Bilder aus der Kamera

    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        if let f = foto { foto = nil; f(frame.capturedImage, frame.camera) }
        if suchtCode, frame.timestamp - codeZuletzt > 0.4, !beschaeftigt {
            codeZuletzt = frame.timestamp; beschaeftigt = true
            let puffer = frame.capturedImage
            arbeit.async { [self] in
                let t = codes?.features(in: CIImage(cvPixelBuffer: puffer)).compactMap { ($0 as? CIQRCodeFeature)?.messageString }.first
                DispatchQueue.main.async { self.beschaeftigt = false; if let t, self.suchtCode { self.melde(["art": "code", "text": t]) } }
            }
        }
        guard takt, frame.timestamp - zuletzt > 0.15, !beschaeftigt else { return }
        zuletzt = frame.timestamp
        var m: [String: Any] = ["art": "tiefe", "zeit": frame.timestamp, "M": zahlen(frame.camera.transform), "lage": lage(frame.camera.trackingState), "licht": frame.lightEstimate?.ambientIntensity ?? 1000]
        let r = frame.camera.imageResolution, k = frame.camera.intrinsics
        m["K"] = [k[0][0], k[1][1], k[2][0], k[2][1]].map(Double.init); m["B"] = [r.width, r.height]
        guard case .normal = frame.camera.trackingState, let t = frame.sceneDepth, let g = t.confidenceMap else { melde(m); return }
        beschaeftigt = true
        let tiefe = t.depthMap
        arbeit.async { [self] in
            let (d, w, h) = Self.klein(tiefe, g)
            m["w"] = w; m["h"] = h; m["T"] = d.base64EncodedString()
            DispatchQueue.main.async { self.beschaeftigt = false; if self.takt { self.melde(m) } }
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
        guard let p = d["p"] as? [[Double]], let boden = d["boden"] as? Double, let h = d["h"] as? Double, p.count > 2 else { return }
        let farben = d["farben"] as? [Int] ?? []
        for i in p.indices {
            let a = p[i], b = p[(i + 1) % p.count], l = hypot(b[0] - a[0], b[1] - a[1])
            guard l > 0.02 else { continue }
            let farbe = (farben.indices.contains(i) && farben[i] == 1) ? UIColor(red: 0.2, green: 0.85, blue: 0.62, alpha: 1) : UIColor(red: 1, green: 0.76, blue: 0.3, alpha: 1)
            for y in [boden, boden + h] { waende.addChildNode(stab(l, farbe, waagerecht: true, x: (a[0] + b[0]) / 2, y: y, z: -(a[1] + b[1]) / 2, w: atan2(b[1] - a[1], b[0] - a[0]))) }
            waende.addChildNode(stab(h, farbe, waagerecht: false, x: a[0], y: boden + h / 2, z: -a[1], w: 0))
        }
    }

    private func stab(_ l: Double, _ f: UIColor, waagerecht: Bool, x: Double, y: Double, z: Double, w: Double) -> SCNNode {
        let k = SCNBox(width: waagerecht ? l : 0.012, height: waagerecht ? 0.012 : l, length: 0.012, chamferRadius: 0)
        k.firstMaterial?.diffuse.contents = f; k.firstMaterial?.lightingModel = .constant; k.firstMaterial?.readsFromDepthBuffer = false
        let n = SCNNode(geometry: k); n.position = SCNVector3(x, y, z); n.eulerAngles.y = Float(w)
        return n
    }
}

struct Kamerabild: UIViewRepresentable {
    let messung: Messung
    func makeUIView(context: Context) -> ARSCNView { messung.bild }
    func updateUIView(_ v: ARSCNView, context: Context) {}
}
