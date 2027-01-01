import ARKit
import RoomPlan

/// Apples Raumerkennung: findet Wände, Ecken, Türen (auch offene), Fenster und Möbel schon während des Gehens.
/// Sie liefert die Form, die Millimeter misst danach der eigene Messkern. Läuft auf derselben Kamera wie die übrige Aufnahme.
final class Raumplan: NSObject, RoomCaptureSessionDelegate {
    static var geht: Bool { RoomCaptureSession.isSupported }
    private let sitzung: RoomCaptureSession, melde: ([String: Any]) -> Void
    private var fertig: (([String: Any]?) -> Void)?, zuletzt = 0.0, letzter: CapturedRoom?
    private(set) var laeuft = false
    /// Sobald die Raumerkennung ihre eigene Kameraeinstellung gesetzt hat. Dabei geht die Tiefe verloren und muss neu eingeschaltet werden.
    var gestartet: () -> Void = {}
    private(set) var meldungen = 0, waende = 0

    init(_ ar: ARSession, melde: @escaping ([String: Any]) -> Void) {
        sitzung = RoomCaptureSession(arSession: ar); self.melde = melde
        super.init(); sitzung.delegate = self
    }

    func start() { letzter = nil; laeuft = true; meldungen = 0; waende = 0; var c = RoomCaptureSession.Configuration(); c.isCoachingEnabled = false; sitzung.run(configuration: c) }

    /// Beendet den Raum, die Kamera läuft weiter. So liegt der nächste Raum im selben Koordinatensystem.
    func ende(_ f: @escaping ([String: Any]?) -> Void) {
        guard laeuft else { return f(letzter.map(Self.werte)) }
        fertig = f; laeuft = false; sitzung.stop(pauseARSession: false)
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) { [weak self] in self?.gib(nil) } // nie hängen bleiben
    }
    func abbruch() { fertig = nil; if laeuft { laeuft = false; sitzung.stop(pauseARSession: false) } }
    private func gib(_ r: CapturedRoom?) { guard let f = fertig else { return }; fertig = nil; f((r ?? letzter).map(Self.werte)) }

    func captureSession(_ session: RoomCaptureSession, didUpdate room: CapturedRoom) {
        DispatchQueue.main.async { [self] in
            guard laeuft else { return }
            letzter = room; meldungen += 1; waende = room.walls.count; let t = CACurrentMediaTime(); guard t - zuletzt > 0.4 else { return }
            zuletzt = t; melde(Self.werte(room).merging(["art": "raumplan"]) { a, _ in a })
        }
    }
    func captureSession(_ session: RoomCaptureSession, didStartWith configuration: RoomCaptureSession.Configuration) { DispatchQueue.main.async { if self.laeuft { self.gestartet() } } }
    func captureSession(_ session: RoomCaptureSession, didProvide instruction: RoomCaptureSession.Instruction) {
        let t: String
        switch instruction {
        case .moveCloseToWall: t = "Geh näher an die Wand."
        case .moveAwayFromWall: t = "Geh etwas von der Wand weg."
        case .slowDown: t = "Langsamer bewegen."
        case .turnOnLight: t = "Mach mehr Licht an."
        case .lowTexture: t = "Hier sehe ich zu wenig. Nimm eine Ecke oder ein Möbel mit ins Bild."
        default: t = ""
        }
        DispatchQueue.main.async { self.melde(["art": "hinweis", "text": t]) }
    }
    func captureSession(_ session: RoomCaptureSession, didEndWith data: CapturedRoomData, error: Error?) {
        Task { let r = try? await RoomBuilder(options: [.beautifyObjects]).capturedRoom(from: data); await MainActor.run { self.gib(r) } }
    }

    // MARK: In einfache Zahlen übersetzen. Lage: 16 Werte spaltenweise, Maße: Breite, Höhe, Tiefe in Metern

    static func werte(_ r: CapturedRoom) -> [String: Any] {
        ["waende": r.walls.map { flaeche($0) }, "tueren": r.doors.map { flaeche($0) }, "fenster": r.windows.map { flaeche($0) }, "offen": r.openings.map { flaeche($0) }, "boden": r.floors.map { flaeche($0) },
         "moebel": r.objects.map { o in ["art": moebel(o.category), "M": zahlen(o.transform), "g": [o.dimensions.x, o.dimensions.y, o.dimensions.z].map(Double.init), "sicher": sicher(o.confidence)] as [String: Any] }]
    }
    private static func flaeche(_ f: CapturedRoom.Surface) -> [String: Any] {
        var d: [String: Any] = ["id": f.identifier.uuidString, "M": zahlen(f.transform), "g": [f.dimensions.x, f.dimensions.y, f.dimensions.z].map(Double.init), "sicher": sicher(f.confidence)]
        if let v = f.parentIdentifier { d["in"] = v.uuidString }
        if case .door(let auf) = f.category { d["auf"] = auf }
        if !f.polygonCorners.isEmpty { d["ecken"] = f.polygonCorners.map { [Double($0.x), Double($0.y), Double($0.z)] } }
        if f.curve != nil { d["rund"] = true }
        return d
    }
    private static func sicher(_ c: CapturedRoom.Confidence) -> Int { switch c { case .high: return 2; case .medium: return 1; default: return 0 } }
    private static func zahlen(_ m: simd_float4x4) -> [Double] { [m.columns.0, m.columns.1, m.columns.2, m.columns.3].flatMap { [Double($0.x), Double($0.y), Double($0.z), Double($0.w)] } }
    private static func moebel(_ k: CapturedRoom.Object.Category) -> String {
        switch k {
        case .bed: return "Bett"
        case .table: return "Tisch"
        case .chair: return "Stuhl"
        case .sofa: return "Sofa"
        case .storage: return "Schrank"
        case .refrigerator: return "Kühlschrank"
        case .stove, .oven: return "Herd"
        case .dishwasher: return "Spülmaschine"
        case .washerDryer: return "Waschmaschine"
        case .sink: return "Waschtisch"
        case .toilet: return "WC"
        case .bathtub: return "Badewanne"
        case .television: return "Fernseher"
        case .fireplace: return "Kamin"
        case .stairs: return "Treppe"
        @unknown default: return "Möbel"
        }
    }
}
