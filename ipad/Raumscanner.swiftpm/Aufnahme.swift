import RealityKit
import SwiftUI

/// Ein Möbel mit Fotos von allen Seiten aufnehmen und auf dem iPad in ein 3D-Modell umrechnen (Object Capture von Apple). Im Simulator gibt es diese Funktion nicht.
@MainActor final class Aufnahme: ObservableObject, Identifiable {
    enum Schritt: Equatable { case kamera, rechnen(Double), fehler(String) }
    let id: String, name: String, wand: Bool
    @Published var schritt = Schritt.kamera
    private let fertig: ([String: Any]) -> Void
    private var arbeit: Task<Void, Never>?, zu = false
    private var bilder: URL { Self.ordner(id).appendingPathComponent("Bilder", isDirectory: true) }
    private var merker: URL { Self.ordner(id).appendingPathComponent("Merker", isDirectory: true) }

    static func ordner(_ id: String) -> URL { Ablage.ordner.appendingPathComponent("objekte/" + String(id.filter { $0.isLetter || $0.isNumber || $0 == "-" }.prefix(60)), isDirectory: true) }
    /// Fotos, aus denen noch kein Modell geworden ist: Die Berechnung lässt sich ohne neue Aufnahme wiederholen.
    static func fotosDa(_ id: String) -> Int { (try? FileManager.default.contentsOfDirectory(atPath: ordner(id).appendingPathComponent("Bilder").path))?.filter { !$0.hasPrefix(".") }.count ?? 0 }
    static func weg(_ id: String) { try? FileManager.default.removeItem(at: ordner(id)) }
    /// Liegen gebliebene Aufnahmen belegen schnell ein paar hundert Megabyte, darum nach drei Tagen weg damit.
    static func aufraeumen() {
        let o = Ablage.ordner.appendingPathComponent("objekte")
        for u in (try? FileManager.default.contentsOfDirectory(at: o, includingPropertiesForKeys: [.contentModificationDateKey])) ?? [] where ((try? u.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast).timeIntervalSinceNow < -3 * 86400 { try? FileManager.default.removeItem(at: u) }
    }

    init(id: String, name: String, wand: Bool, fertig: @escaping ([String: Any]) -> Void) { self.id = id; self.name = name; self.wand = wand; self.fertig = fertig }

    func schliesse(_ d: [String: Any]) { guard !zu else { return }; zu = true; arbeit?.cancel(); UIApplication.shared.isIdleTimerDisabled = false; fertig(d) }
    func abbrechen() { Self.weg(id); schliesse(["abgebrochen": true]) }
    func spaeter() { schliesse(["spaeter": true]) }

    #if targetEnvironment(simulator)
    static let geht = false
    static var wandGeht: Bool { false }
    func beginne(rechnen: Bool) {}
    #else
    static var geht: Bool { ObjectCaptureSession.isSupported && PhotogrammetrySession.isSupported }
    static var wandGeht: Bool { if #available(iOS 18, *) { return geht }; return false }
    @Published var sitzung: ObjectCaptureSession?

    func beginne(rechnen: Bool) {
        UIApplication.shared.isIdleTimerDisabled = true
        if rechnen { rechne(); return }
        Self.weg(id); schritt = .kamera
        do { for u in [bilder, merker] { try FileManager.default.createDirectory(at: u, withIntermediateDirectories: true) } } catch { schritt = .fehler("Auf dem iPad ist kein Platz für die Fotos frei."); return }
        var c = ObjectCaptureSession.Configuration(); c.checkpointDirectory = merker
        let s = ObjectCaptureSession(); s.start(imagesDirectory: bilder, configuration: c); sitzung = s
    }

    /// Die Kamera muss ganz aus sein, bevor gerechnet wird, sonst reicht der Speicher nicht.
    func rechne() {
        sitzung = nil; schritt = .rechnen(0); let bilder = bilder, merker = merker, id = id, wand = wand
        arbeit = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 700_000_000)
            do {
                let modell = Self.ordner(id).appendingPathComponent("modell.usdz"); try? FileManager.default.removeItem(at: modell)
                var c = PhotogrammetrySession.Configuration(); c.checkpointDirectory = merker; c.isObjectMaskingEnabled = !wand
                let s = try PhotogrammetrySession(input: bilder, configuration: c); try s.process(requests: [.modelFile(url: modell, detail: .reduced)])
                var da = false
                try await withTaskCancellationHandler {
                    for try await o in s.outputs {
                        switch o {
                        case .requestProgress(_, let f): self?.schritt = .rechnen(min(0.98, f))
                        case .requestComplete: da = true
                        case .requestError(_, let e): throw e
                        case .processingCancelled: throw CancellationError()
                        case .processingComplete: if !da { throw Fotomodell.Fehler("Aus den Fotos ist kein Modell entstanden.") }
                        default: break
                        }
                        if case .processingComplete = o { break }
                    }
                } onCancel: { s.cancel() }
                guard da, !Task.isCancelled else { return }
                let meter = Fotomodell.ausdehnung(modell), ziel = Ablage.netz(id)
                let n = try await Task.detached(priority: .userInitiated) { try Fotomodell.netz(modell, meter: meter, nach: ziel) }.value
                Self.weg(id); self?.schliesse(["dreiecke": n])
            } catch is CancellationError {} catch { if !Task.isCancelled { self?.schritt = .fehler(error.localizedDescription) } }
        }
    }
    #endif
}

struct Aufnahmeseite: View {
    @ObservedObject var a: Aufnahme
    @Environment(\.scenePhase) private var phase
    private let gruen = Color(red: 0.35, green: 0.72, blue: 0.6)
    var body: some View {
        ZStack {
            Color(red: 0.07, green: 0.1, blue: 0.09).ignoresSafeArea()
            switch a.schritt {
            case .kamera:
                #if targetEnvironment(simulator)
                EmptyView()
                #else
                if let s = a.sitzung { Kameraschritt(a: a, s: s, gruen: gruen) }
                #endif
            case .rechnen(let f):
                VStack(spacing: 22) {
                    Text("\(a.name) wird berechnet").font(.title.bold())
                    ProgressView(value: f).tint(gruen).frame(maxWidth: 420)
                    Text("\(Int(f * 100)) %").font(.title2.monospacedDigit())
                    Text("Das dauert einige Minuten. Lass die App so lange offen und leg das iPad ruhig hin. Die Fotos sind gesichert.").multilineTextAlignment(.center).frame(maxWidth: 480).foregroundStyle(.white.opacity(0.75))
                    Button("Später berechnen") { a.spaeter() }.buttonStyle(Knopf())
                }.padding(32)
            case .fehler(let t):
                VStack(spacing: 18) {
                    Text("Das Modell ist nicht fertig geworden").font(.title.bold()).multilineTextAlignment(.center)
                    Text(t).multilineTextAlignment(.center).frame(maxWidth: 520).foregroundStyle(.white.opacity(0.75))
                    #if !targetEnvironment(simulator)
                    if Aufnahme.fotosDa(a.id) >= 10 { Button("Noch einmal berechnen") { a.rechne() }.buttonStyle(Knopf(haupt: gruen)) }
                    Button("Neu fotografieren") { a.beginne(rechnen: false) }.buttonStyle(Knopf())
                    #endif
                    Button("Abbrechen") { a.abbrechen() }.buttonStyle(Knopf())
                }.padding(32)
            }
        }.foregroundStyle(.white).preferredColorScheme(.dark)
    }
}

struct Knopf: ButtonStyle {
    var haupt: Color?
    @Environment(\.isEnabled) private var an
    func makeBody(configuration c: Configuration) -> some View {
        c.label.font(.headline).padding(.horizontal, 22).frame(minHeight: 54).foregroundStyle(haupt == nil ? .white : Color(red: 0.05, green: 0.12, blue: 0.09))
            .background(haupt ?? Color(red: 0.11, green: 0.14, blue: 0.13).opacity(0.92), in: RoundedRectangle(cornerRadius: 14)).opacity(an ? (c.isPressed ? 0.7 : 1) : 0.4)
    }
}

#if !targetEnvironment(simulator)
/// Kamera mit Führung. Die Ansicht selbst bringt von Apple nur Bild, Kasten und Ring mit, alle Texte sind unsere.
struct Kameraschritt: View {
    @ObservedObject var a: Aufnahme
    var s: ObjectCaptureSession
    let gruen: Color
    @State private var runde = 1
    @State private var hinweis: String?
    @State private var fragen = false
    private var genug: Int { a.wand ? 40 : 25 }
    var body: some View {
        ZStack {
            kamera.ignoresSafeArea()
            VStack(spacing: 14) {
                Text(satz).font(.title3.weight(.semibold)).multilineTextAlignment(.center).padding(.horizontal, 22).padding(.vertical, 14).background(Color.black.opacity(0.72), in: RoundedRectangle(cornerRadius: 16)).padding(.top, 12).accessibilityAddTraits(.updatesFrequently)
                Spacer()
                if s.state == .capturing { Text("\(s.numberOfShotsTaken) Fotos" + (s.numberOfShotsTaken < genug ? ", mindestens \(genug)" : "")).font(.headline.monospacedDigit()).padding(.horizontal, 18).padding(.vertical, 10).background(Color.black.opacity(0.72), in: Capsule()) }
                ViewThatFits { HStack(spacing: 12) { knoepfe }; VStack(spacing: 10) { knoepfe } }.padding(.bottom, 18)
            }.padding(.horizontal, 20)
        }
        .onChange(of: s.userCompletedScanPass) { _, voll in if voll, !a.wand { fragen = true } }
        .onChange(of: s.state) { _, z in
            if z == .completed { a.rechne() }
            if case .failed(let e) = z { a.sitzung = nil; a.schritt = .fehler(e.localizedDescription) }
        }
        .alert(runde < 3 ? "Runde \(runde) ist voll" : "Alle drei Runden sind voll", isPresented: $fragen) {
            if runde < 3 { Button("Runde \(runde + 1) starten") { runde += 1; s.beginNewScanPass() } }
            Button(runde < 3 ? "Reicht, Modell berechnen" : "Modell berechnen") { s.finish() }
        } message: { Text(runde == 1 ? "Geh noch einmal herum und halte das iPad höher, schräg nach unten. So wird die Oberseite genau." : runde == 2 ? "Zum Schluss eine Runde tief, knapp über dem Boden." : "Jetzt rechnet das iPad.") }
    }
    @ViewBuilder private var kamera: some View { if #available(iOS 18, *) { ObjectCaptureView(session: s).hideObjectReticle(a.wand) } else { ObjectCaptureView(session: s) } }

    private var satz: String {
        if s.state == .capturing {
            let f = s.feedback
            if f.contains(.environmentTooDark) { return "Zu dunkel. Mach mehr Licht an, sonst werden keine Fotos gemacht." }
            if f.contains(.movingTooFast) { return "Langsamer, die Fotos verwackeln." }
            if f.contains(.outOfFieldOfView) { return "Richte das iPad wieder auf \(a.name)." }
            if f.contains(.objectTooClose) { return "Geh einen Schritt zurück." }
            if f.contains(.objectTooFar) { return "Geh näher heran." }
            if f.contains(.environmentLowLight) { return "Mit mehr Licht werden die Farben besser." }
            if s.cameraTracking != .normal { return "Halte das iPad kurz ruhig, es sucht den Raum." }
            if f.contains(.overCapturing) { return "Mehr Fotos passen nicht. Tippe auf „Modell berechnen“." }
            return a.wand ? "Fahr langsam alle Seiten ab: vorne, links, rechts, oben. Erst hoch, dann tief." : "Geh langsam rundherum, bis der Ring voll ist."
        }
        switch s.state {
        case .initializing: return "Die Kamera startet"
        case .ready: return hinweis ?? (a.wand ? "Stell dich vor \(a.name), so nah, dass es das Bild füllt." : "Richte die Bildmitte auf \(a.name).")
        case .detecting: return "Zieh den Kasten, bis das ganze Möbel darin steht, aber nichts anderes."
        case .finishing: return "Die Fotos werden gesichert"
        default: return ""
        }
    }
    @ViewBuilder private var knoepfe: some View {
        switch s.state {
        case .ready:
            Button("Abbrechen") { s.cancel(); a.abbrechen() }.buttonStyle(Knopf())
            if a.wand { Button("Aufnahme starten") { s.startCapturing() }.buttonStyle(Knopf(haupt: gruen)) }
            else { Button("Möbel auswählen") { hinweis = s.startDetecting() ? nil : "Ich sehe den Boden vor dem Möbel noch nicht. Geh etwas zurück und schwenk langsam." }.buttonStyle(Knopf(haupt: gruen)) }
        case .detecting:
            Button("Neu wählen") { _ = s.resetDetection() }.buttonStyle(Knopf())
            Button("Aufnahme starten") { s.startCapturing() }.buttonStyle(Knopf(haupt: gruen))
        case .capturing:
            Button("Abbrechen") { s.cancel(); a.abbrechen() }.buttonStyle(Knopf())
            Button("Foto") { s.requestImageCapture() }.buttonStyle(Knopf()).disabled(!s.canRequestImageCapture)
            Button("Modell berechnen") { s.finish() }.buttonStyle(Knopf(haupt: gruen)).disabled(s.numberOfShotsTaken < genug)
        case .initializing: Button("Abbrechen") { s.cancel(); a.abbrechen() }.buttonStyle(Knopf())
        default: ProgressView().tint(.white).controlSize(.large)
        }
    }
}
#endif
