import CoreImage
import Foundation
import ImageIO

/// Alles bleibt auf dem Gerät: Aufmaß als Text, Fotos und wartende Sendungen als Dateien.
enum Ablage {
    static let ordner: URL = {
        let u = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Raumscanner", isDirectory: true)
        for n in ["fotos", "post", "netze"] { try? FileManager.default.createDirectory(at: u.appendingPathComponent(n), withIntermediateDirectories: true) }
        return u
    }()
    private static func sauber(_ s: String) -> String { String(s.filter { $0.isLetter || $0.isNumber || $0 == "-" }.prefix(60)) }
    static func foto(_ id: String) -> URL { ordner.appendingPathComponent("fotos/\(sauber(id)).jpg") }
    static func post(_ id: String) -> URL { ordner.appendingPathComponent("post/\(sauber(id)).bin") }
    static func netz(_ id: String) -> URL { ordner.appendingPathComponent("netze/\(sauber(id)).rn") }
    static func postWeg(_ id: String) { try? FileManager.default.removeItem(at: post(id)) }

    static let datei = ordner.appendingPathComponent("aufmass.json"), vorher = ordner.appendingPathComponent("aufmass-vorher.json")
    /// Erst die alte Fassung beiseitelegen, dann in einem Zug schreiben. So geht bei einem Absturz nichts verloren.
    static func merke(_ t: String) -> Bool {
        guard !t.isEmpty else { return false }
        if let alt = try? Data(contentsOf: datei), alt.count > 2 { try? alt.write(to: vorher, options: .atomic) }
        return (try? Data(t.utf8).write(to: datei, options: .atomic)) != nil
    }
    static func hole() -> String? {
        for u in [datei, vorher] { if let b = try? Data(contentsOf: u), (try? JSONSerialization.jsonObject(with: b)) != nil { return String(decoding: b, as: UTF8.self) } }
        return nil
    }

    static let malen = CIContext()
    static func jpeg(_ b: CIImage, _ q: Double) -> Data? { malen.jpegRepresentation(of: b, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!, options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): q]) }
    /// Vierteldrehungen gegen den Uhrzeiger, so wie der Messkern sie festlegt
    static func gedreht(_ b: CIImage, _ k: Int) -> CIImage { (0..<max(0, k)).reduce(b) { x, _ in x.oriented(.left) } }

    /// Ersetzt "@foto:ID:DREHUNG" durch das Bild, auch wenn der Text selbst als Zeichenkette in JSON steckt (dann ist jedes Anführungszeichen maskiert). So müssen die großen Bilder nie durch die Oberfläche.
    static func mitFotos(_ text: String) -> Data {
        var a = Data(), rest = Substring(text)
        while let r = rest.range(of: "\"@foto:") {
            a.append(Data(rest[..<r.lowerBound].utf8)); let innen = a.last == UInt8(ascii: "\\"); rest = rest[r.upperBound...]
            guard let e = rest.firstIndex(of: "\"") else { break }
            let t = rest[..<e].filter { $0 != "\\" }.split(separator: ":"); rest = rest[rest.index(after: e)...]
            let j = t.first.flatMap { CIImage(contentsOf: foto(String($0))) }.flatMap { jpeg(gedreht($0, t.count > 1 ? Int(t[1]) ?? 0 : 0), 0.85) }
            if innen, j == nil { a.removeLast() }
            a.append(Data((j.map { "\"data:image/jpeg;base64,\($0.base64EncodedString())\(innen ? "\\" : "")\"" } ?? "null").utf8))
        }
        a.append(Data(rest.utf8)); return a
    }
}
