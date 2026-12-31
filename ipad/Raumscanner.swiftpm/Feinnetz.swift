import Foundation
#if canImport(simd)
import simd
#endif

/// Verschmilzt alle Tiefenbilder zu einem feinen, farbigen Netz. Viele Messungen derselben Stelle werden gemittelt, dadurch verschwindet das Rauschen,
/// und Kanten bleiben schärfer als im groben Netz von ARKit. Nur Foundation und simd, damit es sich ohne iPad prüfen lässt.
final class Feinnetz {
    /// Würfel mit 8 × 8 × 8 Zellen. d: Abstand zur Fläche (-1…1 der Tiefe `rand`), w: Gewicht, f: Farbe × 256 und ihr Gewicht × 500. 8 KB je Würfel
    final class Block {
        var d = [Float](repeating: 0, count: 512), w = [Float](repeating: 0, count: 512), f = [SIMD4<UInt16>](repeating: .zero, count: 512)
    }
    let zelle: Float, rand: Float, weit: Float = 4.5
    private(set) var bloecke = [SIMD3<Int32>: Block]()
    private(set) var bilder = 0, voll = false
    private let hoechstens: Int

    init(zelle: Float = 0.01, hoechstens: Int = 90_000) { self.zelle = zelle; rand = 4 * zelle; self.hoechstens = hoechstens }

    private static func teile(_ v: SIMD3<Float>) -> SIMD3<Int32> { SIMD3<Int32>(Int32(v.x.rounded(.down)), Int32(v.y.rounded(.down)), Int32(v.z.rounded(.down))) }

    /// tiefe in Metern (0 = unsicher), farbe RGB je Punkt oder leer, K = [fx, fy, cx, cy] in Punkten des Tiefenbilds, M: Kameralage (blickt nach -z)
    func dazu(tiefe: [Float], farbe: [UInt8], w: Int, h: Int, K: [Float], M: simd_float4x4) {
        guard tiefe.count == w * h, K.count == 4 else { return }
        bilder += 1
        let o = SIMD3<Float>(M.columns.3.x, M.columns.3.y, M.columns.3.z), bunt = farbe.count == 3 * w * h, blockweite = 8 * zelle
        // 1. Welche Würfel berührt dieses Bild?
        var neu = Set<SIMD3<Int32>>()
        for y in stride(from: 1, to: h - 1, by: 2) {
            for x in stride(from: 1, to: w - 1, by: 2) {
                let t = tiefe[y * w + x]; guard t > 0.2, t < weit else { continue }
                let k = SIMD4<Float>((Float(x) + 0.5 - K[2]) / K[0], -(Float(y) + 0.5 - K[3]) / K[1], -1, 0), q = M * k, r = SIMD3<Float>(q.x, q.y, q.z)
                var letzter: SIMD3<Int32>?
                for s in [-rand, -rand / 3, rand / 3, rand] { let b = Self.teile((o + r * (t + s)) / blockweite); if b != letzter { neu.insert(b); letzter = b } }
            }
        }
        // 2. Jede Zelle dieser Würfel ins Tiefenbild halten
        let R = M.inverse
        var liste = [(SIMD3<Int32>, Block)](); liste.reserveCapacity(neu.count)
        for b in neu { if let v = bloecke[b] { liste.append((b, v)) } else if bloecke.count < hoechstens { let v = Block(); bloecke[b] = v; liste.append((b, v)) } else { voll = true } }
        let zelle = zelle, rand = rand, weit = weit
        tiefe.withUnsafeBufferPointer { T in
            farbe.withUnsafeBufferPointer { F in
                DispatchQueue.concurrentPerform(iterations: liste.count) { n in
                    let (b, v) = liste[n], ecke = SIMD3<Float>(Float(b.x), Float(b.y), Float(b.z)) * (8 * zelle)
                    v.d.withUnsafeMutableBufferPointer { D in v.w.withUnsafeMutableBufferPointer { W in v.f.withUnsafeMutableBufferPointer { C in
                        for i in 0..<512 {
                            let p = ecke + (SIMD3<Float>(Float(i & 7), Float((i >> 3) & 7), Float(i >> 6)) + 0.5) * zelle, k = R * SIMD4<Float>(p.x, p.y, p.z, 1), z = -k.z
                            guard z > 0.2 else { continue }
                            let u = k.x / z * K[0] + K[2] - 0.5, a = -k.y / z * K[1] + K[3] - 0.5, x = Int(u.rounded(.down)), y = Int(a.rounded(.down))
                            guard x >= 1, y >= 1, x < w - 2, y < h - 2 else { continue }
                            // zwischen vier Messpunkten mitteln, aber nie über eine Kante hinweg
                            let t0 = T[y * w + x], t1 = T[y * w + x + 1], t2 = T[(y + 1) * w + x], t3 = T[(y + 1) * w + x + 1], lo = min(t0, t1, t2, t3), hi = max(t0, t1, t2, t3)
                            guard lo > 0.2, hi < weit else { continue }
                            let fx = u - Float(x), fy = a - Float(y), glatt = hi - lo < 0.02 + 0.03 * lo
                            let t = glatt ? (t0 * (1 - fx) + t1 * fx) * (1 - fy) + (t2 * (1 - fx) + t3 * fx) * fy : T[(fy < 0.5 ? y : y + 1) * w + (fx < 0.5 ? x : x + 1)]
                            let s = t - z; guard s > -rand else { continue }
                            // nah und senkrecht gemessen zählt mehr als weit weg oder streifend
                            let nx = abs(T[y * w + x + 1] - T[y * w + x - 1]) * K[0] / (2 * t), ny = abs(T[(y + 1) * w + x] - T[(y - 1) * w + x]) * K[1] / (2 * t), cos = 1 / (1 + nx * nx + ny * ny).squareRoot()
                            var g = max(0.05, cos * cos) / max(0.25, t * t); if !glatt { g *= 0.25 }; if s > rand { g *= 0.3 }
                            let alt = W[i], ges = alt + g
                            D[i] = (D[i] * alt + min(1, s / rand) * g) / ges; W[i] = min(ges, 60)
                            if bunt, abs(s) < rand * 0.6 { let q = 3 * ((fy < 0.5 ? y : y + 1) * w + (fx < 0.5 ? x : x + 1)); 
                                let c = C[i], a = Float(c.w) / 500, n = a + g, e = g / n; func misch(_ x: UInt16, _ y: UInt8) -> UInt16 { UInt16(max(0, min(65535, Float(x) + (Float(y) * 256 - Float(x)) * e))) }
                                C[i] = SIMD4<UInt16>(misch(c.x, F[q]), misch(c.y, F[q + 1]), misch(c.z, F[q + 2]), UInt16(min(60000, n * 500 + 1))) }
                        }
                    } } }
                }
            }
        }
    }

    struct Netz { var ecken = [Float](), dreiecke = [UInt32](), farben = [UInt8]() }

    /// Fläche herausziehen: je Zelle mit Vorzeichenwechsel eine Ecke, je durchstoßener Kante zwei Dreiecke.
    func netz(mindestens: Float = 0.6) -> Netz {
        var n = Netz(), nummer = [SIMD3<Int32>: [Int32]]()
        func lies(_ b: SIMD3<Int32>, _ x: Int, _ y: Int, _ z: Int, _ nah: inout [SIMD3<Int32>: Block]) -> (Block, Int)? {
            let q = SIMD3<Int32>(b.x + Int32(x >> 3), b.y + Int32(y >> 3), b.z + Int32(z >> 3))
            let v: Block; if let a = nah[q] { v = a } else if let a = bloecke[q] { nah[q] = a; v = a } else { return nil }
            return (v, (x & 7) | (y & 7) << 3 | (z & 7) << 6)
        }
        let kanten = [(0, 1), (2, 3), (4, 5), (6, 7), (0, 2), (1, 3), (4, 6), (5, 7), (0, 4), (1, 5), (2, 6), (3, 7)]
        for (b, _) in bloecke {
            var nah = [SIMD3<Int32>: Block](), N = [Int32](repeating: -1, count: 512), etwas = false
            for z in 0..<8 { for y in 0..<8 { for x in 0..<8 {
                var D = [Float](repeating: 0, count: 8), voll = true, plus = 0, F = SIMD4<Float>.zero
                for c in 0..<8 {
                    guard let (v, i) = lies(b, x + (c & 1), y + ((c >> 1) & 1), z + (c >> 2), &nah), v.w[i] > mindestens else { voll = false; break }
                    D[c] = v.d[i]; if D[c] > 0 { plus += 1 }; let c = v.f[i], g = Float(c.w); F += SIMD4<Float>(Float(c.x) / 256 * g, Float(c.y) / 256 * g, Float(c.z) / 256 * g, g)
                }
                guard voll, plus > 0, plus < 8 else { continue }
                var s = SIMD3<Float>.zero, m: Float = 0
                for (a, e) in kanten where (D[a] > 0) != (D[e] > 0) {
                    let t = D[a] / (D[a] - D[e]), A = SIMD3<Float>(Float(a & 1), Float((a >> 1) & 1), Float(a >> 2)), E = SIMD3<Float>(Float(e & 1), Float((e >> 1) & 1), Float(e >> 2))
                    s += A + (E - A) * t; m += 1
                }
                let p = (SIMD3<Float>(Float(b.x) * 8 + Float(x), Float(b.y) * 8 + Float(y), Float(b.z) * 8 + Float(z)) + s / m + 0.5) * zelle
                N[x | y << 3 | z << 6] = Int32(n.ecken.count / 3); etwas = true
                n.ecken.append(p.x); n.ecken.append(p.y); n.ecken.append(p.z)
                let f = F.w > 0 ? F / F.w : SIMD4<Float>(200, 200, 200, 1)
                for k in 0..<3 { n.farben.append(UInt8(max(0, min(255, f[k])))) }
            } } }
            if etwas { nummer[b] = N }
        }
        func ecke(_ b: SIMD3<Int32>, _ x: Int, _ y: Int, _ z: Int) -> UInt32? {
            let q = SIMD3<Int32>(b.x + Int32(x >> 3), b.y + Int32(y >> 3), b.z + Int32(z >> 3)); guard let N = nummer[q] else { return nil }
            let i = N[(x & 7) | (y & 7) << 3 | (z & 7) << 6]; return i < 0 ? nil : UInt32(i)
        }
        for (b, _) in nummer {
            var nah = [SIMD3<Int32>: Block]()
            for z in 0..<8 { for y in 0..<8 { for x in 0..<8 {
                guard let (v, i) = lies(b, x, y, z, &nah), v.w[i] > mindestens else { continue }
                for achse in 0..<3 {
                    let (ax, ay, az) = achse == 0 ? (1, 0, 0) : achse == 1 ? (0, 1, 0) : (0, 0, 1)
                    guard let (u, j) = lies(b, x + ax, y + ay, z + az, &nah), u.w[j] > mindestens, (v.d[i] > 0) != (u.d[j] > 0) else { continue }
                    let (p, q) = achse == 0 ? ((0, 1, 0), (0, 0, 1)) : achse == 1 ? ((0, 0, 1), (1, 0, 0)) : ((1, 0, 0), (0, 1, 0))
                    guard let e0 = ecke(b, x, y, z), let e1 = ecke(b, x - p.0, y - p.1, z - p.2), let e2 = ecke(b, x - p.0 - q.0, y - p.1 - q.1, z - p.2 - q.2), let e3 = ecke(b, x - q.0, y - q.1, z - q.2) else { continue }
                    n.dreiecke += v.d[i] > 0 ? [e0, e2, e1, e0, e3, e2] : [e0, e1, e2, e0, e2, e3] // zeigt dorthin, wo die Kamera stand
                }
            } } }
        }
        return n
    }

    /// Kleine lose Teile entfernen, sie sind fast immer Messfehler an Kanten.
    static func ohneKruemel(_ n: Netz, unter: Int = 250) -> Netz {
        var vater = [Int32](repeating: 0, count: n.ecken.count / 3); for i in vater.indices { vater[i] = Int32(i) }
        func wurzel(_ i: Int32) -> Int32 { var i = i; while vater[Int(i)] != i { vater[Int(i)] = vater[Int(vater[Int(i)])]; i = vater[Int(i)] }; return i }
        for i in stride(from: 0, to: n.dreiecke.count, by: 3) { let a = wurzel(Int32(n.dreiecke[i])); for k in 1...2 { let b = wurzel(Int32(n.dreiecke[i + k])); if a != b { vater[Int(b)] = a } } }
        var zahl = [Int32: Int](); for i in stride(from: 0, to: n.dreiecke.count, by: 3) { zahl[wurzel(Int32(n.dreiecke[i])), default: 0] += 1 }
        var neu = [Int32](repeating: -1, count: vater.count), e = Netz()
        for i in stride(from: 0, to: n.dreiecke.count, by: 3) where zahl[wurzel(Int32(n.dreiecke[i]))]! >= unter {
            for k in 0..<3 { let a = Int(n.dreiecke[i + k]); if neu[a] < 0 { neu[a] = Int32(e.ecken.count / 3); e.ecken += n.ecken[(3 * a)..<(3 * a + 3)]; e.farben += n.farben[(3 * a)..<(3 * a + 3)] }; e.dreiecke.append(UInt32(neu[a])) }
        }
        return e
    }

    /// Ebene, einfarbige Stellen brauchen keine Dreiecke alle Zentimeter: dort Ecken zusammenlegen, Kanten, Falten und Muster bleiben fein.
    func vereinfacht(_ n: Netz, fehler: Float = 0.0015) -> Netz {
        struct Sammler { var z: Float = 0, p = SIMD3<Float>.zero, a = SIMD3<Float>.zero, b = SIMD3<Float>.zero, n = SIMD3<Float>.zero, f = SIMD3<Float>.zero, q = SIMD3<Float>.zero, teile = 0, gut = true }
        let N = n.ecken.count / 3; guard N > 0 else { return n }
        var normal = [SIMD3<Float>](repeating: .zero, count: N), mitte = SIMD3<Float>.zero
        func ort(_ i: Int) -> SIMD3<Float> { SIMD3<Float>(n.ecken[3 * i], n.ecken[3 * i + 1], n.ecken[3 * i + 2]) }
        for i in stride(from: 0, to: n.dreiecke.count, by: 3) {
            let a = Int(n.dreiecke[i]), b = Int(n.dreiecke[i + 1]), c = Int(n.dreiecke[i + 2]), u = ort(b) - ort(a), v = ort(c) - ort(a)
            let k = SIMD3<Float>(u.y * v.z - u.z * v.y, u.z * v.x - u.x * v.z, u.x * v.y - u.y * v.x); normal[a] += k; normal[b] += k; normal[c] += k
        }
        for i in 0..<N { mitte += ort(i) / Float(N) }
        var S = [Sammler](); S.reserveCapacity(N); var ziel = [Int32](repeating: 0, count: N)
        for i in 0..<N {
            let p = ort(i) - mitte, k = normal[i], l = (k.x * k.x + k.y * k.y + k.z * k.z).squareRoot(), f = SIMD3<Float>(Float(n.farben[3 * i]), Float(n.farben[3 * i + 1]), Float(n.farben[3 * i + 2])) / 255
            var s = Sammler(); s.z = 1; s.p = p; s.a = p * p; s.b = SIMD3<Float>(p.x * p.y, p.y * p.z, p.z * p.x); s.n = l > 0 ? k / l : .zero; s.f = f; s.q = f * f; s.teile = 1; S.append(s); ziel[i] = Int32(i)
        }
        for stufe in [Float(2), 4, 8] {
            var platz = [SIMD3<Int32>: Int32](), neu = [Sammler](), wohin = [Int32](repeating: -1, count: S.count), glieder = [[Int32]]()
            for (i, s) in S.enumerated() where s.gut {
                let k = Self.teile((s.p / s.z + mitte) / (stufe * zelle))
                if let j = platz[k] { let j = Int(j); neu[j].z += s.z; neu[j].p += s.p; neu[j].a += s.a; neu[j].b += s.b; neu[j].n += s.n; neu[j].f += s.f; neu[j].q += s.q; neu[j].teile += 1; glieder[j].append(Int32(i)) } else { platz[k] = Int32(neu.count); neu.append(s); neu[neu.count - 1].teile = 1; glieder.append([Int32(i)]) }
            }
            var fertig = [Sammler]()
            for (i, s) in S.enumerated() where !s.gut { wohin[i] = Int32(fertig.count); fertig.append(s) }
            for (j, s) in neu.enumerated() {
                let l = (s.n.x * s.n.x + s.n.y * s.n.y + s.n.z * s.n.z).squareRoot(), k = l > 0 ? s.n / l : .zero, m = s.p / s.z, a = s.a / s.z - m * m, b = s.b / s.z - SIMD3<Float>(m.x * m.y, m.y * m.z, m.z * m.x)
                let quer = k.x * k.x * a.x + k.y * k.y * a.y + k.z * k.z * a.z + 2 * (k.x * k.y * b.x + k.y * k.z * b.y + k.z * k.x * b.z), g = s.f / s.z, bunt = s.q / s.z - g * g
                if l / s.z > 0.97, quer < fehler * fehler, max(bunt.x, bunt.y, bunt.z) < 0.0025 { var t = s; t.gut = true; for i in glieder[j] { wohin[Int(i)] = Int32(fertig.count) }; fertig.append(t) } else { for i in glieder[j] { var t = S[Int(i)]; t.gut = false; wohin[Int(i)] = Int32(fertig.count); fertig.append(t) } }
            }
            for i in 0..<N { ziel[i] = wohin[Int(ziel[i])] }
            S = fertig
        }
        var e = Netz()
        for s in S { let p = s.p / s.z + mitte, f = s.f / s.z * 255; e.ecken += [p.x, p.y, p.z]; for k in 0..<3 { e.farben.append(UInt8(max(0, min(255, f[k])))) } }
        for i in stride(from: 0, to: n.dreiecke.count, by: 3) { let a = ziel[Int(n.dreiecke[i])], b = ziel[Int(n.dreiecke[i + 1])], c = ziel[Int(n.dreiecke[i + 2])]; if a != b, b != c, a != c { e.dreiecke += [UInt32(a), UInt32(b), UInt32(c)] } }
        return e
    }

    /// Dateiform "RN1" mit Klasse je Dreieck (0) und Farbe je Ecke
    static func datei(_ n: Netz) -> Data {
        var d = Data(); [UInt32(0x00314e52), UInt32(n.ecken.count / 3), UInt32(n.dreiecke.count / 3)].withUnsafeBytes { d.append(contentsOf: $0) }
        n.ecken.withUnsafeBytes { d.append(contentsOf: $0) }; n.dreiecke.withUnsafeBytes { d.append(contentsOf: $0) }
        d.append(Data(count: n.dreiecke.count / 3)); d.append(contentsOf: n.farben); return d
    }
}
