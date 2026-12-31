import CoreGraphics
import Foundation
import ModelIO
import RealityKit

/// Macht aus dem Modell der Fotoaufnahme (USDZ mit Bild) ein farbiges Netz im Format des Raumscans: "RN1", Ecken in Metern, Dreiecke, Klassen, Farben.
enum Fotomodell {
    struct Fehler: LocalizedError { let errorDescription: String?; init(_ t: String) { errorDescription = t } }

    private struct Bild {
        let b: Int, h: Int, roh: [UInt8]
        init?(_ t: MDLTexture) {
            guard let c = t.imageFromTexture()?.takeUnretainedValue() else { return nil }
            self.init(c)
        }
        init?(_ c: CGImage) {
            let w = min(2048, c.width), hh = min(2048, c.height); var d = [UInt8](repeating: 0, count: w * hh * 4)
            let ok = d.withUnsafeMutableBytes { z -> Bool in
                guard let k = CGContext(data: z.baseAddress, width: w, height: hh, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return false }
                k.draw(c, in: CGRect(x: 0, y: 0, width: w, height: hh)); return true
            }
            guard ok else { return nil }; b = w; h = hh; roh = d
        }
        /// Mittel über 3 × 3 Bildpunkte; v zeigt im Modell nach oben, im Bild nach unten
        func farbe(_ u: Float, _ v: Float) -> (UInt8, UInt8, UInt8) {
            func in01(_ a: Float) -> Float { a >= 0 && a <= 1 ? a : a - a.rounded(.down) } // genau 1 ist der Bildrand, nicht wieder der Anfang
            let x = min(b - 1, Int(in01(u) * Float(b))), y = min(h - 1, Int((1 - in01(v)) * Float(h))); var s = (0, 0, 0)
            for j in -1...1 { for i in -1...1 { let q = 4 * (min(h - 1, max(0, y + j)) * b + min(b - 1, max(0, x + i))); s.0 += Int(roh[q]); s.1 += Int(roh[q + 1]); s.2 += Int(roh[q + 2]) } }
            return (UInt8(s.0 / 9), UInt8(s.1 / 9), UInt8(s.2 / 9))
        }
    }

    /// Größte Ausdehnung in Metern, wie RealityKit sie versteht. Gleicht Dateien aus, deren Einheit nicht Meter ist.
    @MainActor static func ausdehnung(_ u: URL) -> Float? { (try? Entity.load(contentsOf: u)).map { let e = $0.visualBounds(relativeTo: nil).extents; return max(e.x, e.y, e.z) } }

    static func netz(_ quelle: URL, meter: Float?, nach ziel: URL) throws -> Int {
        let a = MDLAsset(url: quelle); a.loadTextures(); var gesehen = [String]()
        var ecken = [Float](), dreiecke = [UInt32](), farben = [UInt8](), bilder = [ObjectIdentifier: Bild]()
        for i in 0..<a.count { try sammle(a.object(at: i), &ecken, &dreiecke, &farben, &bilder, &gesehen) }
        guard dreiecke.count >= 900 else { throw Fehler("Das Modell ist leer (\(gesehen.prefix(12).joined(separator: ", "))).") }
        var lo = [Float](repeating: .infinity, count: 3), hi = [Float](repeating: -.infinity, count: 3)
        for i in ecken.indices { lo[i % 3] = min(lo[i % 3], ecken[i]); hi[i % 3] = max(hi[i % 3], ecken[i]) }
        let gross = max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); guard gross.isFinite, gross > 0 else { throw Fehler("Das Modell ist beschädigt.") }
        if let meter, meter > 0, abs(meter / gross - 1) > 0.02 { let f = meter / gross; for i in ecken.indices { ecken[i] *= f } }
        var d = Data()
        [UInt32(0x00314e52), UInt32(ecken.count / 3), UInt32(dreiecke.count / 3)].withUnsafeBytes { d.append(contentsOf: $0) }
        ecken.withUnsafeBytes { d.append(contentsOf: $0) }; dreiecke.withUnsafeBytes { d.append(contentsOf: $0) }
        d.append(Data(count: dreiecke.count / 3)); d.append(contentsOf: farben)
        try d.write(to: ziel, options: .atomic); return dreiecke.count / 3
    }

    private static func sammle(_ o: MDLObject, _ ecken: inout [Float], _ dreiecke: inout [UInt32], _ farben: inout [UInt8], _ bilder: inout [ObjectIdentifier: Bild], _ gesehen: inout [String]) throws {
        gesehen.append("\(type(of: o)) \((o as? MDLMesh).map { "\($0.vertexCount) Ecken, \($0.submeshes?.count ?? -1) Teile" } ?? "")")
        if let m = o as? MDLMesh {
            let M = MDLTransform.globalTransform(with: m, atTime: 0)
            guard let p = m.vertexAttributeData(forAttributeNamed: MDLVertexAttributePosition, as: .float3) else { throw Fehler("Dem Modell fehlen die Ecken.") }
            let t = m.vertexAttributeData(forAttributeNamed: MDLVertexAttributeTextureCoordinate, as: .float2), ab = UInt32(ecken.count / 3)
            for i in 0..<m.vertexCount { let q = p.dataStart.advanced(by: i * p.stride).assumingMemoryBound(to: Float.self), w = M * simd_float4(q[0], q[1], q[2], 1); ecken.append(w.x); ecken.append(w.y); ecken.append(w.z); farben.append(150); farben.append(150); farben.append(150) }
            for case let s as MDLSubmesh in m.submeshes ?? [] {
                guard s.geometryType == .triangles || s.geometryType == .quads else { continue }
                var bild: Bild?, einfarbig: (UInt8, UInt8, UInt8)?
                if let e = s.material?.property(with: .baseColor) {
                    if let x = e.textureSamplerValue?.texture { let k = ObjectIdentifier(x); if bilder[k] == nil { bilder[k] = Bild(x) }; bild = bilder[k] }
                    else if e.type == .float3 || e.type == .color { let f = e.type == .float3 ? e.float3Value : simd_float3(Float(e.color?.components?[0] ?? 0.6), Float(e.color?.components?.dropFirst().first ?? 0.6), Float(e.color?.components?.dropFirst(2).first ?? 0.6)); func b(_ x: Float) -> UInt8 { UInt8(max(0, min(255, (x <= 0.0031308 ? 12.92 * x : 1.055 * pow(x, 1 / 2.4) - 0.055) * 255))) }; einfarbig = (b(f.x), b(f.y), b(f.z)) }
                }
                let ib = s.indexBuffer(asIndexType: .uInt32), karte = ib.map(), I = karte.bytes.assumingMemoryBound(to: UInt32.self), n = s.geometryType == .quads ? 4 : 3
                for f in 0..<(s.indexCount / n) {
                    let L = (0..<n).map { I[f * n + $0] }; guard L.allSatisfy({ $0 < UInt32(m.vertexCount) }) else { continue }
                    for k in 1..<(n - 1) { dreiecke.append(ab + L[0]); dreiecke.append(ab + L[k]); dreiecke.append(ab + L[k + 1]) }
                    for i in L { var c = einfarbig; if let bild, let t { let q = t.dataStart.advanced(by: Int(i) * t.stride).assumingMemoryBound(to: Float.self); if q[0].isFinite, q[1].isFinite { c = bild.farbe(q[0], q[1]) } }; if let c { let z = 3 * Int(ab + i); farben[z] = c.0; farben[z + 1] = c.1; farben[z + 2] = c.2 } }
                }
            }
        }
        for k in o.children.objects { try sammle(k, &ecken, &dreiecke, &farben, &bilder, &gesehen) }
    }
}
