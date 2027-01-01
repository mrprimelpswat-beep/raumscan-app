import SwiftUI
import UniformTypeIdentifiers
import WebKit

/// Verbindet die Oberfläche (Kern/) mit Kamera, Ablage und Versand.
final class Bruecke: NSObject, ObservableObject, WKScriptMessageHandlerWithReply, WKURLSchemeHandler, WKUIDelegate, WKNavigationDelegate {
    let messung = Messung(), post = Post()
    weak var web: WKWebView?
    @Published private(set) var bereit = false
    @Published private(set) var kamera = false
    @Published private(set) var aufnahme: Aufnahme?
    private var lidar = false
    private(set) var protokoll: [String] = []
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
        case "geraet": bereit = true; replyHandler(["lidar": lidar, "netz": lidar && Messung.netzGeht, "plan": lidar && Raumplan.geht, "foto3d": MainActor.assumeIsolated { Aufnahme.geht }, "foto3dWand": MainActor.assumeIsolated { Aufnahme.wandGeht }, "modell": UIDevice.current.model, "system": UIDevice.current.systemVersion], nil)
        case "jsfehler": notiere("Skript: \(d["text"] as? String ?? "?")"); replyHandler(true, nil)
        case "start": kamera = true; messung.start(neu: d["neu"] as? Bool ?? false, netzNeu: d["netzNeu"] as? Bool ?? false, mitPlan: d["plan"] as? Bool ?? false); replyHandler(true, nil)
        case "technik": replyHandler(messung.technik(), nil)
        case "planEnde": messung.planEnde { replyHandler($0, nil) }
        case "takt": messung.takt = d["an"] as? Bool ?? false; messung.scharf = messung.takt && d["scharf"] as? Bool ?? false; replyHandler(true, nil)
        case "halt": messung.halt(); replyHandler(true, nil)
        case "waende": messung.zeichne(d); messung.punkte(d["punkte"] as? [[Double]] ?? [], an: d["an"] as? Int ?? -1); replyHandler(true, nil)
        case "flaechen": replyHandler(messung.flaechen(), nil)
        case "code": messung.suchtCode = d["an"] as? Bool ?? false; replyHandler(true, nil)
        case "foto": messung.fotografiere { replyHandler($0, nil) }
        case "fotoWeg": (d["ids"] as? [String] ?? []).forEach { try? FileManager.default.removeItem(at: Ablage.foto($0)) }; replyHandler(true, nil)
        case "netz": messung.netz(nach: Ablage.netz(d["id"] as? String ?? "x")) { replyHandler($0, nil) }
        case "lege": let b = Data(base64Encoded: d["b"] as? String ?? ""), u = Ablage.netz(d["id"] as? String ?? "x"); replyHandler(b.map { (try? $0.write(to: u, options: .atomic)) != nil } ?? false, nil)
        case "netzWeg": (d["ids"] as? [String] ?? []).forEach { try? FileManager.default.removeItem(at: Ablage.netz($0)) }; replyHandler(true, nil)
        case "foto3d": MainActor.assumeIsolated { fotografiere(d) }; replyHandler(true, nil)
        case "foto3dStand": let id = d["id"] as? String ?? "x"; replyHandler(["netz": FileManager.default.fileExists(atPath: Ablage.netz(id).path), "fotos": MainActor.assumeIsolated { Aufnahme.fotosDa(id) }], nil)
        case "foto3dWeg": (d["ids"] as? [String] ?? []).forEach { i in MainActor.assumeIsolated { Aufnahme.weg(i) }; try? FileManager.default.removeItem(at: Ablage.netz(i)) }; replyHandler(true, nil)
        case "merke": replyHandler(Ablage.merke(d["text"] as? String ?? ""), nil)
        case "hole": replyHandler(Ablage.hole(), nil)
        case "fuehlen": UINotificationFeedbackGenerator().notificationOccurred(d["gut"] as? Bool == true ? .success : .warning); replyHandler(true, nil)
        case "einstellungen": if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }; replyHandler(true, nil)
        case "suche": Task { let a = await post.suche(Ziel(d)); await MainActor.run { replyHandler(a, nil) } }
        case "sende": Task { let a = await post.sende(Ziel(d), id: d["id"] as? String ?? "", text: d["text"] as? String); await MainActor.run { replyHandler(a, nil) } }
        case "stand": Task { let a = await post.stand(Ziel(d), id: d["id"] as? String ?? ""); await MainActor.run { replyHandler(a, nil) } }
        case "live": Task { let a = await post.live(Ziel(d), text: d["text"] as? String ?? "{}"); await MainActor.run { replyHandler(a, nil) } }
        case "verwirf": Ablage.postWeg(d["id"] as? String ?? ""); replyHandler(true, nil)
        case "datei": sichern(d["name"] as? String ?? "Raumscan.txt", d["text"] as? String ?? "") { replyHandler($0, nil) }
        default: replyHandler(nil, "unbekannt")
        }
    }

    /// Möbel mit Fotos aufnehmen. Das Ergebnis liegt als Netz in der Ablage, die Oberfläche erfährt es als Ereignis oder fragt später mit „foto3dStand“ nach.
    @MainActor private func fotografiere(_ d: [String: Any]) {
        guard aufnahme == nil, Aufnahme.geht, let id = d["id"] as? String else { return rufe(["art": "foto3d", "id": d["id"] as? String ?? "", "fehler": "Dieses iPad kann keine Fotomodelle berechnen."]) }
        messung.halt(); let a = Aufnahme(id: id, name: d["name"] as? String ?? "Möbel", wand: d["wand"] as? Bool ?? false) { [weak self] e in self?.aufnahme = nil; self?.rufe(e.merging(["art": "foto3d", "id": id]) { x, _ in x }) }
        aufnahme = a; a.beginne(rechnen: d["rechnen"] as? Bool ?? false)
    }

    /// Ablegen in „Dateien“, auch auf einen USB-C-Stick. Braucht kein Netz.
    private func sichern(_ name: String, _ text: String, _ fertig: @escaping (String?) -> Void) {
        let u = FileManager.default.temporaryDirectory.appendingPathComponent(name.replacingOccurrences(of: "/", with: "-"))
        guard (try? Ablage.mitFotos(text).write(to: u)) != nil, let oben = web?.window?.rootViewController else { return fertig(nil) }
        datei = fertig
        let w = UIDocumentPickerViewController(forExporting: [u], asCopy: true); w.delegate = self
        oben.present(w, animated: true)
    }

    // MARK: Start der Oberfläche

    @MainActor func pruefeSensor() { lidar = Messung.geht; Aufnahme.aufraeumen() }
    func lade() {
        protokoll = ["Raumscanner \(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""), \(UIDevice.current.model), iPadOS \(UIDevice.current.systemVersion), LiDAR \(lidar ? "ja" : "nein")"]
        web?.load(URLRequest(url: URL(string: "raum://app/index.html" + (ProcessInfo.processInfo.arguments.contains("-beispiel") ? "?beispiel" : ""))!))
    }
    private func notiere(_ t: String) { if protokoll.count < 40 { protokoll.append(t) } }
    func webView(_ v: WKWebView, didFail n: WKNavigation!, withError e: Error) { notiere("Laden: \(e.localizedDescription)") }
    func webView(_ v: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { notiere("Öffnen: \(e.localizedDescription)") }
    func webView(_ v: WKWebView, didFinish n: WKNavigation!) { notiere("Seite geladen") }
    /// iPadOS beendet die Seite bei Speichermangel. Gespeicherte Räume bleiben, die Oberfläche kommt von selbst wieder.
    func webViewWebContentProcessDidTerminate(_ v: WKWebView) { messung.halt(); bereit = false; lade(); notiere("Die Seite wurde beendet und neu geladen.") }

    /// Rückfragen der Oberfläche, zum Beispiel vor dem Löschen. Ohne diesen Teil gilt jede Frage als „Nein“.
    func webView(_ v: WKWebView, runJavaScriptConfirmPanelWithMessage text: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard let oben = v.window?.rootViewController, oben.presentedViewController == nil else { return completionHandler(false) }
        let a = UIAlertController(title: text, message: nil, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Abbrechen", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "Ja", style: .destructive) { _ in completionHandler(true) })
        oben.present(a, animated: true)
    }

    // MARK: Dateien der Oberfläche

    func webView(_ v: WKWebView, start t: WKURLSchemeTask) {
        guard let u = t.request.url else { return }
        let pfad = u.path, name = pfad == "/" ? "index.html" : String(pfad.dropFirst()), foto = pfad.hasPrefix("/foto/"), netz = pfad.hasPrefix("/netz/")
        guard !pfad.contains(".."), let b = foto ? try? Data(contentsOf: Ablage.foto(String(pfad.dropFirst(6).prefix { $0 != "." }))) : netz ? try? Data(contentsOf: Ablage.netz(String(pfad.dropFirst(6)))) : Kern.datei(name) else { notiere("fehlt: \(name)"); t.didReceive(HTTPURLResponse(url: u, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!); t.didFinish(); return }
        let art = ["html": "text/html", "js": "text/javascript", "css": "text/css", "svg": "image/svg+xml", "jpg": "image/jpeg"][foto ? "jpg" : (name as NSString).pathExtension] ?? "application/octet-stream"
        t.didReceive(HTTPURLResponse(url: u, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": art + (art.hasPrefix("text") ? "; charset=utf-8" : ""), "Content-Length": "\(b.count)", "Cache-Control": "no-store"])!)
        t.didReceive(b); t.didFinish(); if !foto, !netz { notiere("\(name): \(b.count) Bytes") }
    }
    func webView(_ v: WKWebView, stop t: WKURLSchemeTask) {}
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
        c.userContentController.addUserScript(WKUserScript(source: "const mf=(t)=>webkit.messageHandlers.geraet.postMessage({art:'jsfehler',text:String(t).slice(0,300)});addEventListener('error',(e)=>mf(e.message?e.message+' '+(e.filename||'')+':'+e.lineno:'nicht geladen: '+(e.target.src||e.target.href)),true);addEventListener('unhandledrejection',(e)=>mf(e.reason&&e.reason.stack||e.reason));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let v = WKWebView(frame: .zero, configuration: c)
        v.navigationDelegate = bruecke
        v.uiDelegate = bruecke
        v.isOpaque = false; v.backgroundColor = .clear; v.scrollView.backgroundColor = .clear
        v.scrollView.contentInsetAdjustmentBehavior = .never; v.scrollView.bounces = false
        v.allowsLinkPreview = false
        if #available(iOS 16.4, *) { v.isInspectable = true }
        bruecke.web = v
        bruecke.lade()
        return v
    }
    func updateUIView(_ v: WKWebView, context: Context) {}
}
