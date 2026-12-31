import SwiftUI
import UniformTypeIdentifiers
import WebKit

/// Verbindet die Oberfläche (Kern/) mit Kamera, Ablage und Versand.
final class Bruecke: NSObject, ObservableObject, WKScriptMessageHandlerWithReply, WKURLSchemeHandler, WKUIDelegate {
    let messung = Messung(), post = Post()
    weak var web: WKWebView?
    private var datei: ((String?) -> Void)?

    override init() {
        super.init()
        messung.melde = { [weak self] in self?.rufe($0) }
        post.melde = { [weak self] t in self?.rufe(["art": "post", "text": t]) }
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.rufe(["art": "wieder"]) }
    }

    /// Bewusst der alte Aufruf: callAsyncJavaScript zieht eine Bibliothek nach, die es erst ab iPadOS 26 gibt; darunter startet die App dann nicht.
    private func rufe(_ d: [String: Any]) {
        guard JSONSerialization.isValidJSONObject(d), let b = try? JSONSerialization.data(withJSONObject: d), let s = String(data: b, encoding: .utf8) else { return }
        web?.evaluateJavaScript("window.vomGeraet?.(\(s));0", completionHandler: nil)
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard let d = m.body as? [String: Any], let art = d["art"] as? String else { return replyHandler(nil, "unbekannt") }
        switch art {
        case "geraet": replyHandler(["lidar": Messung.geht, "modell": UIDevice.current.model, "system": UIDevice.current.systemVersion], nil)
        case "start": messung.start(neu: d["neu"] as? Bool ?? false); replyHandler(true, nil)
        case "takt": messung.takt = d["an"] as? Bool ?? false; replyHandler(true, nil)
        case "halt": messung.halt(); replyHandler(true, nil)
        case "waende": messung.zeichne(d); replyHandler(true, nil)
        case "code": messung.suchtCode = d["an"] as? Bool ?? false; replyHandler(true, nil)
        case "foto": messung.fotografiere { replyHandler($0, nil) }
        case "fotoWeg": (d["ids"] as? [String] ?? []).forEach { try? FileManager.default.removeItem(at: Ablage.foto($0)) }; replyHandler(true, nil)
        case "merke": replyHandler(Ablage.merke(d["text"] as? String ?? ""), nil)
        case "hole": replyHandler(Ablage.hole(), nil)
        case "fuehlen": UINotificationFeedbackGenerator().notificationOccurred(d["gut"] as? Bool == true ? .success : .warning); replyHandler(true, nil)
        case "einstellungen": if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }; replyHandler(true, nil)
        case "suche": Task { let a = await post.suche(Ziel(d)); await MainActor.run { replyHandler(a, nil) } }
        case "sende": Task { let a = await post.sende(Ziel(d), id: d["id"] as? String ?? "", text: d["text"] as? String); await MainActor.run { replyHandler(a, nil) } }
        case "stand": Task { let a = await post.stand(Ziel(d), id: d["id"] as? String ?? ""); await MainActor.run { replyHandler(a, nil) } }
        case "verwirf": Ablage.postWeg(d["id"] as? String ?? ""); replyHandler(true, nil)
        case "datei": sichern(d["name"] as? String ?? "Raumscan.txt", d["text"] as? String ?? "") { replyHandler($0, nil) }
        default: replyHandler(nil, "unbekannt")
        }
    }

    /// Ablegen in „Dateien“, auch auf einen USB-C-Stick. Braucht kein Netz.
    private func sichern(_ name: String, _ text: String, _ fertig: @escaping (String?) -> Void) {
        let u = FileManager.default.temporaryDirectory.appendingPathComponent(name.replacingOccurrences(of: "/", with: "-"))
        guard (try? Ablage.mitFotos(text).write(to: u)) != nil, let oben = web?.window?.rootViewController else { return fertig(nil) }
        datei = fertig
        let w = UIDocumentPickerViewController(forExporting: [u], asCopy: true); w.delegate = self
        oben.present(w, animated: true)
    }

    // MARK: Dateien der Oberfläche

    func webView(_ v: WKWebView, start t: WKURLSchemeTask) {
        guard let u = t.request.url else { return }
        let pfad = u.path, datei = pfad.hasPrefix("/foto/") ? Ablage.foto(String(pfad.dropFirst(6).prefix { $0 != "." })) : Self.kern.appendingPathComponent(pfad == "/" ? "index.html" : String(pfad.dropFirst()))
        guard !pfad.contains(".."), let b = try? Data(contentsOf: datei) else { t.didReceive(HTTPURLResponse(url: u, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!); t.didFinish(); return }
        let art = ["html": "text/html", "js": "text/javascript", "css": "text/css", "svg": "image/svg+xml", "jpg": "image/jpeg"][datei.pathExtension] ?? "application/octet-stream"
        t.didReceive(HTTPURLResponse(url: u, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": art + (art.hasPrefix("text") ? "; charset=utf-8" : ""), "Content-Length": "\(b.count)", "Cache-Control": "no-store"])!)
        t.didReceive(b); t.didFinish()
    }
    func webView(_ v: WKWebView, stop t: WKURLSchemeTask) {}
    static let kern = Bundle.main.resourceURL!.appendingPathComponent("Kern", isDirectory: true)
}

extension Bruecke: UIDocumentPickerDelegate {
    func documentPicker(_ c: UIDocumentPickerViewController, didPickDocumentsAt u: [URL]) { datei?(u.first?.lastPathComponent); datei = nil }
    func documentPickerWasCancelled(_ c: UIDocumentPickerViewController) { datei?(nil); datei = nil }
}

struct Oberflaeche: UIViewRepresentable {
    let bruecke: Bruecke
    func makeUIView(context: Context) -> WKWebView {
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(bruecke, forURLScheme: "raum")
        c.userContentController.addScriptMessageHandler(bruecke, contentWorld: .page, name: "geraet")
        let v = WKWebView(frame: .zero, configuration: c)
        v.isOpaque = false; v.backgroundColor = .clear; v.scrollView.backgroundColor = .clear
        v.scrollView.contentInsetAdjustmentBehavior = .never; v.scrollView.bounces = false
        v.allowsLinkPreview = false
        if #available(iOS 16.4, *) { v.isInspectable = true }
        bruecke.web = v
        v.load(URLRequest(url: URL(string: "raum://app/index.html")!))
        return v
    }
    func updateUIView(_ v: WKWebView, context: Context) {}
}
