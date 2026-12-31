import CoreImage
import Foundation
// Prüft Versand, Suche, Verschlüsselung und Bilddrehung gegen den echten Empfänger des Revit-Assistenten.
func pruefe(_ n: String, _ ok: Bool) { print(ok ? "OK    " : "FEHLER", n); if !ok { schlecht += 1 } }
var schlecht = 0
let k = Data(base64Encoded: CommandLine.arguments[1].replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/") + "=")!, port = UInt16(47824)
let z = Ziel(wo: ["127.0.0.1"], port: port, k: k), p = Post()
pruefe("bekannte Adresse", (await p.suche(z))["wo"] as? String == "127.0.0.1")
print(Post.netze().map { "\($0.first ?? "") … \($0.count)" })
let t0 = Date(), s = await p.suche(Ziel(wo: ["10.255.255.1"], port: port, k: k)); print("Suche im Netz:", s, Date().timeIntervalSince(t0))
pruefe("falscher Schlüssel wird abgewiesen", (await p.suche(Ziel(wo: ["127.0.0.1"], port: port, k: Data(repeating: 1, count: 32))))["wo"] == nil)
let r = CGRect(x: 0, y: 0, width: 40, height: 20), links = CIImage(color: .red).cropped(to: CGRect(x: 30, y: 0, width: 10, height: 20)).composited(over: CIImage(color: .blue).cropped(to: r)) // rechts rot
try Ablage.jpeg(links, 1)!.write(to: Ablage.foto("probe-1"))
let g = Ablage.gedreht(links, 1), e = g.extent; var px = [UInt8](repeating: 0, count: 4)
Ablage.malen.render(g, toBitmap: &px, rowBytes: 4, bounds: CGRect(x: e.midX, y: e.maxY - 2, width: 1, height: 1), format: .RGBA8, colorSpace: nil)
pruefe("Drehung: rechts wird oben", px[0] > 200 && px[2] < 60 && e.width == 20 && e.height == 40)
let id = Ziel.kennung(), text = "{\"name\":\"Prüfung.txt\",\"text\":\"äöü\",\"b\":\"@foto:probe-1:1\",\"c\":\"@foto:fehlt:0\"}"
let a = await p.sende(z, id: id, text: text); pruefe("Übertragung \(a)", a["wo"] != nil)
pruefe("nach dem Senden aufgeräumt", !FileManager.default.fileExists(atPath: Ablage.post(id).path))
let kern = "{\"f\":{\"a\":\"@foto:probe-1:1\",\"b\":\"@foto:fehlt:0\"},\"z\":\"ende\"}", huelle = String(decoding: try JSONSerialization.data(withJSONObject: ["name": "x", "text": kern]), as: UTF8.self)
let aussen = try? JSONSerialization.jsonObject(with: Ablage.mitFotos(huelle)) as? [String: Any], tief = try? JSONSerialization.jsonObject(with: Data((aussen?["text"] as? String ?? "").utf8)) as? [String: Any], ft = tief?["f"] as? [String: Any]
let bild = (ft?["a"] as? String).flatMap { Data(base64Encoded: String($0.split(separator: ",").last!)) }.flatMap { CIImage(data: $0) }
pruefe("Foto im verschachtelten Text, gedreht", bild?.extent.width == 20 && bild?.extent.height == 40 && ft?["b"] is NSNull && tief?["z"] as? String == "ende")
let st = await p.stand(z, id: id); pruefe("Antwort lesen \(st["code"] ?? "")", st["text"] as? String == "{\"plan\":\"zurück\"}")
let l0 = await p.live(z, text: "{\"scan\":\"Küche\"}"); pruefe("Laufende Verbindung: erste Meldung \(l0)", l0["code"] as? Int == 200)
try? await Task.sleep(nanoseconds: 300_000_000)
let l1 = await p.live(z, text: "{\"scan\":\"Bad\"}"); pruefe("Laufende Verbindung: Lage vom PC \(l1)", (l1["text"] as? String)?.contains("Prüfhaus") == true && (l1["text"] as? String)?.contains("Küche") == true)
let weg = await p.sende(Ziel(wo: ["127.0.0.1"], port: 1, k: k), id: "wartet12", text: "{}"); pruefe("PC aus: Sendung wartet \(weg)", weg["fehler"] != nil && FileManager.default.fileExists(atPath: Ablage.post("wartet12").path))
pruefe("Speichern", Ablage.merke("{\"a\":1}") && Ablage.hole() == "{\"a\":1}")
exit(schlecht == 0 ? 0 : 1)
