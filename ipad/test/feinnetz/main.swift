// Prüft das feine Netz: virtueller LiDAR-Gang durch einen Raum aus Dreiecken, dann Abstand jeder Netzecke zur echten Fläche.
// Aufruf: pruefung [Ecken.bin Dreiecke.bin [ZIEL.rn]] – ohne Angabe ein künstliches Zimmer mit Möbeln
import Foundation
#if !canImport(simd)
struct simd_float4x4 {
    var columns: (SIMD4<Float>, SIMD4<Float>, SIMD4<Float>, SIMD4<Float>)
    static func * (m: simd_float4x4, v: SIMD4<Float>) -> SIMD4<Float> { m.columns.0 * v.x + m.columns.1 * v.y + m.columns.2 * v.z + m.columns.3 * v.w }
    var inverse: simd_float4x4 { // nur für starre Lagen
        let (a, b, c, t) = columns; func p(_ q: SIMD4<Float>) -> Float { -(q.x * t.x + q.y * t.y + q.z * t.z) }
        return simd_float4x4(columns: (SIMD4(a.x, b.x, c.x, 0), SIMD4(a.y, b.y, c.y, 0), SIMD4(a.z, b.z, c.z, 0), SIMD4(p(a), p(b), p(c), 1)))
    }
}
#endif
typealias P3 = SIMD3<Float>
func punkt(_ a: P3, _ b: P3) -> Float { a.x * b.x + a.y * b.y + a.z * b.z }
func kreuz(_ a: P3, _ b: P3) -> P3 { P3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x) }
func laenge(_ a: P3) -> Float { punkt(a, a).squareRoot() }

final class Szene: @unchecked Sendable {
    var E = [(P3, P3, P3)](), lo = [P3](), hi = [P3](), a = [Int32](), b = [Int32](), l = [Int32](), r = [Int32](), idx = [Int32]()
    func baue() { idx = E.indices.map { Int32($0) }; _ = knoten(0, E.count) }
    private func knoten(_ x: Int, _ y: Int) -> Int32 {
        var u = P3(repeating: 9e9), o = P3(repeating: -9e9); for i in x..<y { let e = E[Int(idx[i])]; for p in [e.0, e.1, e.2] { u = pointwiseMin(u, p); o = pointwiseMax(o, p) } }
        let n = lo.count; lo.append(u); hi.append(o); a.append(Int32(x)); b.append(Int32(y)); l.append(-1); r.append(-1)
        if y - x > 6 { let d = o - u, k = d.x > d.y && d.x > d.z ? 0 : d.y > d.z ? 1 : 2; idx[x..<y].sort { let p = E[Int($0)], q = E[Int($1)]; return p.0[k] + p.1[k] + p.2[k] < q.0[k] + q.1[k] + q.2[k] }; let m = (x + y) / 2; let li = knoten(x, m), re = knoten(m, y); l[n] = li; r[n] = re }
        return Int32(n)
    }
    func strahl(_ o: P3, _ d: P3) -> (Float, Int) {
        var t: Float = 1e9, wer = -1; let inv = 1 / d; var st = [Int](); st.append(0)
        while let n = st.popLast() {
            let u = (lo[n] - o) * inv, v = (hi[n] - o) * inv, k = pointwiseMin(u, v), g = pointwiseMax(u, v); if max(0, k.x, k.y, k.z) > min(t, g.x, g.y, g.z) { continue }
            if l[n] >= 0 { st.append(Int(l[n])); st.append(Int(r[n])); continue }
            for i in Int(a[n])..<Int(b[n]) { let (A, B, C) = E[Int(idx[i])], e1 = B - A, e2 = C - A, h = kreuz(d, e2), q = punkt(e1, h); if abs(q) < 1e-12 { continue }; let s = o - A, x = punkt(s, h) / q; if x < 0 || x > 1 { continue }; let w = kreuz(s, e1), y = punkt(d, w) / q; if y < 0 || x + y > 1 { continue }; let z = punkt(e2, w) / q; if z > 0.02 && z < t { t = z; wer = Int(idx[i]) } }
        }
        return (t, wer)
    }
}
func quader(_ a: P3, _ b: P3) -> [(P3, P3, P3)] {
    var e = [P3](), L = [(P3, P3, P3)]()
    for i in 0..<8 { let x: Float = i & 1 == 0 ? a.x : b.x, y: Float = i & 2 == 0 ? a.y : b.y, z: Float = i & 4 == 0 ? a.z : b.z; e.append(P3(x, y, z)) }
    let Q: [[Int]] = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]
    for q in Q { L.append((e[q[0]], e[q[1]], e[q[2]])); L.append((e[q[0]], e[q[2]], e[q[3]])) }
    return L
}
let S = Szene(), arg = CommandLine.arguments
if arg.count > 2 {
    let v = try! Data(contentsOf: URL(fileURLWithPath: arg[1])).withUnsafeBytes { Array($0.bindMemory(to: Float.self)) }, t = try! Data(contentsOf: URL(fileURLWithPath: arg[2])).withUnsafeBytes { Array($0.bindMemory(to: UInt32.self)) }
    func p(_ i: UInt32) -> P3 { P3(v[3 * Int(i)], v[3 * Int(i) + 1], v[3 * Int(i) + 2]) }
    for i in stride(from: 0, to: t.count, by: 3) { S.E.append((p(t[i]), p(t[i + 1]), p(t[i + 2]))) }
} else {
    S.E += quader(P3(-2, -1.2, -1.6), P3(2, 1.3, 1.6))
    S.E += quader(P3(-1.9, -1.2, -1.5), P3(-0.9, -0.7, 0.4))
    S.E += quader(P3(1.2, -0.5, -1.5), P3(1.9, -0.46, 0))
    S.E += quader(P3(1.22, -1.2, -1.48), P3(1.27, -0.5, -1.43))
    S.E += quader(P3(0.2, -1.2, 1.2), P3(0.65, -0.72, 1.55))
}
S.baue()
var zz: UInt64 = 7; func zufall() -> Float { zz = zz &* 6364136223846793005 &+ 1442695040888963407; return Float(zz >> 40) / Float(1 << 24) }; func gauss() -> Float { (zufall() + zufall() + zufall() + zufall() - 2) * 1.73 }
let W = 256, H = 192, K: [Float] = [212, 212, 128, 96], fein = Feinnetz(), anfang = Date(); var rechen = 0.0
for standort in [(Float(-0.3), Float(-0.3)), (0.2, -1.0), (0.5, 0.4)] { for n in 0..<60 {
    let w: Float = Float(n % 20) / 20 * 6.4, neig: Float = [0.35, -0.12, -0.6][n / 20], c: Float = cosf(neig)
    let o = P3(standort.0 + 0.2 * cosf(w), 0.2, standort.1 + 0.2 * sinf(w)), f = P3(cosf(w) * c, sinf(neig), sinf(w) * c)
    let re0 = kreuz(f, P3(0, 1, 0)), re = re0 / laenge(re0), ob = kreuz(re, f)
    let M = simd_float4x4(columns: (SIMD4(re.x, re.y, re.z, 0), SIMD4(ob.x, ob.y, ob.z, 0), SIMD4(-f.x, -f.y, -f.z, 0), SIMD4(o.x, o.y, o.z, 1)))
    let wackel = (0..<35).map { _ in gauss() * 0.004 }, versatz = P3(gauss(), gauss() * 0.4, gauss()) * 0.002
    var T = [Float](repeating: 0, count: W * H), F = [UInt8](repeating: 0, count: 3 * W * H); let rausch = (0..<(W * H)).map { _ in gauss() * 0.003 }
    T.withUnsafeMutableBufferPointer { T in F.withUnsafeMutableBufferPointer { F in nonisolated(unsafe) let T = T, F = F; DispatchQueue.concurrentPerform(iterations: H) { y in for x in 0..<W {
        let dx: Float = (Float(x) + 0.5 - K[2]) / K[0], dy: Float = (Float(y) + 0.5 - K[3]) / K[1], d: P3 = re * dx - ob * dy + f, (t, wer) = S.strahl(o, d); guard wer >= 0, t < 4.5 else { continue }
        T[y * W + x] = t * (1 + wackel[(y * 6 / H) * 5 + x * 4 / W]) + rausch[y * W + x]; F[3 * (y * W + x)] = 200; F[3 * (y * W + x) + 1] = 100; F[3 * (y * W + x) + 2] = 50
    } } } }
    var L = M; L.columns.3 += SIMD4(versatz.x, versatz.y, versatz.z, 0); let t0 = Date(); fein.dazu(tiefe: T, farbe: F, w: W, h: H, K: K, M: L); rechen += Date().timeIntervalSince(t0)
} }
let t1 = Date(), roh = Feinnetz.ohneKruemel(fein.netz()), N = fein.vereinfacht(roh), netzzeit = Date().timeIntervalSince(t1)
var ab = [Float]()
for i in stride(from: 0, to: N.dreiecke.count, by: max(3, N.dreiecke.count / 60000 * 3)) {
    let e = (0..<3).map { k -> P3 in let a = 3 * Int(N.dreiecke[i + k]); return P3(N.ecken[a], N.ecken[a + 1], N.ecken[a + 2]) }, m = (e[0] + e[1] + e[2]) / 3, q = kreuz(e[1] - e[0], e[2] - e[0]), l = laenge(q); if l < 1e-9 { continue }; let n = q / l
    let vor = S.strahl(m + n * 0.03, n * -1).0 - 0.03, nach = S.strahl(m - n * 0.03, n).0 - 0.03; ab.append(min(abs(vor), abs(nach)))
}
ab.sort(); let med = ab[ab.count / 2], p95 = ab[ab.count * 95 / 100]
print("Bilder \(fein.bilder), \(Int(rechen / Double(fein.bilder) * 1000)) ms je Bild, Netz \(String(format: "%.1f", netzzeit)) s, \(roh.dreiecke.count / 3) → \(N.dreiecke.count / 3) Dreiecke, \(fein.bloecke.count) Würfel, mittlerer Fehler \(String(format: "%.1f", med * 1000)) mm, 95 % unter \(String(format: "%.1f", p95 * 1000)) mm, Farbe \(N.farben.prefix(3).map(Int.init))")
if arg.count > 3 { try! Feinnetz.datei(N).write(to: URL(fileURLWithPath: arg[3])) }
exit(med < 0.004 && p95 < 0.015 && fein.bilder == 180 && abs(Int(N.farben[0]) - 200) < 3 ? 0 : 1)
