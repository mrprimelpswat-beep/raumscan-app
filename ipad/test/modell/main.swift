// Prüft, ob aus einem USDZ das richtige farbige Netz wird: Größe in Metern, Lage, Farben an der richtigen Stelle.
import Foundation
var schlecht = 0
for n in ["meter", "zenti"] {
    let u = URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent("\(n).usdz"), z = URL(fileURLWithPath: "/tmp/\(n).rn"), meter = MainActor.assumeIsolated { Fotomodell.ausdehnung(u) }
    do {
        let k = try Fotomodell.netz(u, meter: meter, nach: z), d = [UInt8](try Data(contentsOf: z)), v = d.withUnsafeBytes { Int($0.loadUnaligned(fromByteOffset: 4, as: UInt32.self)) }
        var lo = [Float](repeating: 1e9, count: 3), hi = [Float](repeating: -1e9, count: 3), F = [String: [Int]]()
        for i in 0..<v { let p = (0..<3).map { e in d.withUnsafeBytes { $0.loadUnaligned(fromByteOffset: 12 + 12 * i + 4 * e, as: Float.self) } }; for e in 0..<3 { lo[e] = min(lo[e], p[e]); hi[e] = max(hi[e], p[e]) }
            let x = (p[0] - 0.5) / 2, w = p[1] > 0.6 ? (x < 0.4 ? "obenlinks" : x > 0.6 ? "obenrechts" : "") : p[1] < 0.4 ? "unten" : "", q = 12 + 12 * v + 13 * k + 3 * i; F[w, default: [0, 0, 0, 0]][3] += 1; for e in 0..<3 { F[w]![e] += Int(d[q + e]) } }
        func nah(_ w: String, _ s: [Int]) -> Bool { let f = F[w] ?? [0, 0, 0, 1]; return (0..<3).allSatisfy { abs(f[$0] / max(1, f[3]) - s[$0]) < 12 } }
        let ok = k == 1800 && abs(hi[0] - lo[0] - 2) < 0.01 && abs(hi[1] - lo[1] - 1) < 0.01 && abs(lo[0] - 0.5) < 0.01 && nah("obenlinks", [200, 40, 40]) && nah("obenrechts", [40, 180, 60]) && nah("unten", [40, 60, 200])
        print(ok ? "OK    " : "FEHLER", n, k, "Dreiecke, Meter", meter ?? -1, lo, hi, F.mapValues { f in (0..<3).map { f[$0] / max(1, f[3]) } }); if !ok { schlecht += 1 }
    } catch { print("FEHLER", n, error.localizedDescription); schlecht += 1 }
}
exit(schlecht == 0 ? 0 : 1)
