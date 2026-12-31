import CryptoKit
import Foundation
import Network

/// Ein gekoppelter PC oder Laptop: bekannte Adressen, Port und der Schlüssel aus dem QR-Code.
struct Ziel {
    let wo: [String], port: UInt16, k: Data
    init(wo: [String], port: UInt16, k: Data) { self.wo = wo; self.port = port; self.k = k }
    init(_ d: [String: Any]) {
        let p = d["pc"] as? [String: Any] ?? [:]
        let s = (p["k"] as? String ?? "").replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        self.init(wo: p["wo"] as? [String] ?? [], port: UInt16(clamping: p["port"] as? Int ?? 47824), k: Data(base64Encoded: s + "=") ?? Data())
    }
    private func hmac(_ k: Data, _ t: String) -> Data { Data(HMAC<SHA256>.authenticationCode(for: Data(t.utf8), using: SymmetricKey(data: k))) }
    func zeichen(_ teile: String...) -> String { hmac(hmac(k, "mac"), teile.joined(separator: "\n")).map { String(format: "%02x", $0) }.joined() }
    var geheim: SymmetricKey { SymmetricKey(data: hmac(k, "enc")) }
    static func kennung() -> String { (0..<12).map { _ in String(format: "%02x", UInt8.random(in: 0...255)) }.joined() }
}

/// Verschlüsselter Versand im eigenen Netz. Spricht dasselbe Protokoll wie der Handy-Scanner.
final class Post {
    var melde: (String) -> Void = { _ in }

    /// Findet den PC: erst bekannte Adressen, dann das ganze eigene Netz. So klappt es auch im Hotspot, wo jedes Mal andere Nummern gelten.
    func suche(_ z: Ziel) async -> [String: Any] {
        if let w = await erster(z, z.wo, 2.5) { return ["wo": w] }
        for netz in Self.netze() { if let w = await erster(z, netz, 1.2) { return ["wo": w] } }
        return ["fehler": Self.netze().isEmpty ? "netz" : "stumm"]
    }

    private func erster(_ z: Ziel, _ wo: [String], _ zeit: Double) async -> String? {
        await withTaskGroup(of: String?.self) { g in
            var L = wo.makeIterator()
            func naechster() { if let w = L.next() { g.addTask { let id = Ziel.kennung(); let a = await Self.ruf(w, z.port, "/da?id=\(id)&z=\(z.zeichen("da", id, "0"))", nil, zeit); return a?.0 == 200 && a?.1 == Data("da".utf8) ? w : nil } } }
            for _ in 0..<128 { naechster() }
            while let a = await g.next() { if let a { g.cancelAll(); return a }; naechster() }
            return nil
        }
    }

    func sende(_ z: Ziel, id: String, text: String?) async -> [String: Any] {
        do {
            let p = Ablage.post(id)
            if let text { melde("Wird verschlüsselt …"); try Self.verpacke(z, id, Ablage.mitFotos(text)).write(to: p) }
            let b = try Data(contentsOf: p, options: .mappedIfSafe)
            melde("Suche den PC …")
            let s = await suche(z); guard let wo = s["wo"] as? String else { return s }
            melde("\(ByteCountFormatter.string(fromByteCount: Int64(b.count), countStyle: .file)) werden übertragen …")
            let a = await Self.ruf(wo, z.port, "/scan?id=\(id)&z=\(z.zeichen("scan", id, String(b.count)))", b, 300)
            guard a?.0 == 200 else { return ["fehler": a?.0 == 403 ? "fremd" : "abbruch"] }
            Ablage.postWeg(id); return ["wo": wo]
        } catch { return ["fehler": "platz"] }
    }

    func stand(_ z: Ziel, id: String) async -> [String: Any] {
        guard let wo = z.wo.first, let a = await Self.ruf(wo, z.port, "/stand?id=\(id)&z=\(z.zeichen("stand", id, "0"))", nil, 8) else { return ["code": 0] }
        guard a.0 == 200, let t = try? Self.oeffne(z, id, a.1) else { return ["code": a.0] }
        return ["code": 200, "text": t]
    }

    /// Kurzer Austausch während der Arbeit: Was das iPad gerade tut, und was der PC dazu zu sagen hat. Läuft nur über bekannte Adressen.
    func live(_ z: Ziel, text: String) async -> [String: Any] {
        let id = Ziel.kennung(); guard let b = try? Self.verpacke(z, id, Data(text.utf8)), let wo = z.wo.first else { return ["code": 0] }
        guard let a = await Self.ruf(wo, z.port, "/live?id=\(id)&z=\(z.zeichen("live", id, String(b.count)))", b, 5) else { return ["code": 0] }
        guard a.0 == 200, a.1.count > 24, let k = String(data: a.1.prefix(24), encoding: .ascii), let t = try? Self.oeffne(z, k, Data(a.1.dropFirst(24))) else { return ["code": a.0] }
        return ["code": 200, "text": t]
    }

    static func verpacke(_ z: Ziel, _ id: String, _ klar: Data) throws -> Data { try AES.GCM.seal(gzip(klar), using: z.geheim, authenticating: Data(id.utf8)).combined! }
    static func oeffne(_ z: Ziel, _ id: String, _ b: Data) throws -> String { String(decoding: try gunzip(AES.GCM.open(try AES.GCM.SealedBox(combined: b), using: z.geheim, authenticating: Data(id.utf8))), as: UTF8.self) }

    static func gzip(_ d: Data) throws -> Data {
        var a = Data([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3]); a.append(try (d as NSData).compressed(using: .zlib) as Data)
        for v in [crc(d), UInt32(truncatingIfNeeded: d.count)] { withUnsafeBytes(of: v.littleEndian) { a.append(contentsOf: $0) } }
        return a
    }
    static func gunzip(_ d: Data) throws -> Data {
        let b = Data(d); guard b.count > 18, b[0] == 0x1f, b[1] == 0x8b else { throw CocoaError(.fileReadCorruptFile) }
        var i = 10; let f = b[3]
        if f & 4 != 0 { i += 2 + Int(b[i]) + Int(b[i + 1]) << 8 }
        for bit in [UInt8(8), 16] where f & bit != 0 { while b[i] != 0 { i += 1 }; i += 1 }
        if f & 2 != 0 { i += 2 }
        return try (b.subdata(in: i..<(b.count - 8)) as NSData).decompressed(using: .zlib) as Data
    }
    private static let tafel: [UInt32] = (0..<256).map { (0..<8).reduce(UInt32($0)) { c, _ in c & 1 == 1 ? 0xEDB8_8320 ^ (c >> 1) : c >> 1 } }
    static func crc(_ d: Data) -> UInt32 { ~d.reduce(~UInt32(0)) { tafel[Int(($0 ^ UInt32($1)) & 255)] ^ ($0 >> 8) } }

    /// Eine einzelne Anfrage über eine eigene Leitung. Antwort: Status und Inhalt.
    static func ruf(_ wo: String, _ port: UInt16, _ pfad: String, _ koerper: Data?, _ zeit: Double) async -> (Int, Data)? {
        let c = NWConnection(host: NWEndpoint.Host(wo), port: NWEndpoint.Port(rawValue: port)!, using: .tcp), einmal = Einmal()
        return await withTaskCancellationHandler {
            await withCheckedContinuation { (k: CheckedContinuation<(Int, Data)?, Never>) in
                einmal.k = k
                var alles = Data()
                func lies() {
                    c.receive(minimumIncompleteLength: 1, maximumLength: 1 << 20) { d, _, ende, f in
                        if let d { alles.append(d) }
                        if ende || f != nil { einmal.gib(antwort(alles)); c.cancel() } else { lies() }
                    }
                }
                c.stateUpdateHandler = { s in
                    switch s {
                    case .ready:
                        var a = Data("\(koerper == nil ? "GET" : "POST") \(pfad) HTTP/1.1\r\nHost: \(wo):\(port)\r\nConnection: close\r\n\(koerper.map { "Content-Type: application/octet-stream\r\nContent-Length: \($0.count)\r\n" } ?? "")\r\n".utf8)
                        if let koerper { a.append(koerper) }
                        c.send(content: a, completion: .contentProcessed { if $0 != nil { einmal.gib(nil); c.cancel() } })
                        lies()
                    case .failed, .cancelled: einmal.gib(nil)
                    default: break
                    }
                }
                c.start(queue: .global(qos: .userInitiated))
                DispatchQueue.global().asyncAfter(deadline: .now() + zeit) { einmal.gib(nil); c.cancel() }
            }
        } onCancel: { einmal.gib(nil); c.cancel() }
    }
    private static func antwort(_ d: Data) -> (Int, Data)? {
        guard let r = d.range(of: Data("\r\n\r\n".utf8)), let s = String(data: d[..<r.lowerBound], encoding: .isoLatin1)?.split(separator: " "), s.count > 1, let code = Int(s[1].prefix(3)) else { return nil }
        return (code, Data(d[r.upperBound...]))
    }

    /// Alle Nachbaradressen im WLAN, am Hotspot oder am USB-Kabel. Größere Netze werden auf die 254 nächsten begrenzt.
    static func netze() -> [[String]] {
        var L: [[String]] = [], p: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&p) == 0 else { return [] }
        defer { freeifaddrs(p) }
        var q = p
        while let i = q {
            defer { q = i.pointee.ifa_next }
            let name = String(cString: i.pointee.ifa_name)
            guard let a = i.pointee.ifa_addr, a.pointee.sa_family == UInt8(AF_INET), name.hasPrefix("en") || name.hasPrefix("bridge"), i.pointee.ifa_flags & UInt32(IFF_UP) != 0 else { continue }
            let ip = a.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { UInt32(bigEndian: $0.pointee.sin_addr.s_addr) }
            guard ip >> 24 == 10 || ip >> 16 == 0xC0A8 || ip >> 20 == 0xAC1 else { continue }
            L.append((1...254).map { ip & 0xFFFF_FF00 | $0 }.filter { $0 != ip }.map { "\($0 >> 24).\($0 >> 16 & 255).\($0 >> 8 & 255).\($0 & 255)" })
        }
        return L
    }
}

private final class Einmal: @unchecked Sendable {
    private let schloss = NSLock(); private var gegeben = false, vorab: (Int, Data)?? = nil
    private var fort: CheckedContinuation<(Int, Data)?, Never>?
    var k: CheckedContinuation<(Int, Data)?, Never>? {
        get { fort }
        set { schloss.lock(); fort = newValue; let v = vorab; if v != nil { fort = nil }; schloss.unlock(); if let v { newValue?.resume(returning: v) } }
    }
    func gib(_ a: (Int, Data)?) {
        schloss.lock(); if gegeben { schloss.unlock(); return }
        gegeben = true; let f = fort; fort = nil; if f == nil { vorab = .some(a) }; schloss.unlock()
        f?.resume(returning: a)
    }
}
