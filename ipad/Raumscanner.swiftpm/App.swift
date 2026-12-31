import SwiftUI

@main struct RaumscannerApp: App {
    var body: some Scene { WindowGroup { Wurzel() } }
}

/// Startet in kleinen Schritten: erst nur Text, dann der Sensor, dann die Oberfläche, die Kamera erst beim Scannen. Bleibt etwas hängen, steht der letzte Schritt noch da.
struct Wurzel: View {
    @StateObject private var bruecke = Bruecke()
    @State private var schritt = 1
    var body: some View {
        ZStack {
            if bruecke.kamera { Kamerabild(messung: bruecke.messung).ignoresSafeArea() }
            if schritt > 2 { Oberflaeche(bruecke: bruecke).ignoresSafeArea() }
            if let a = bruecke.aufnahme { Aufnahmeseite(a: a).transition(.opacity) }
            if !bruecke.bereit, bruecke.aufnahme == nil { Start(bruecke: bruecke, schritt: schritt) }
        }
        .task {
            try? await Task.sleep(nanoseconds: 300_000_000); schritt = 2
            try? await Task.sleep(nanoseconds: 300_000_000); bruecke.pruefeSensor(); schritt = 3
        }
    }
}

/// Steht da, bis die Oberfläche sich meldet. Klappt das nicht, nennt sie den Grund, statt schwarz zu bleiben.
struct Start: View {
    @ObservedObject var bruecke: Bruecke
    let schritt: Int
    @State private var zuLange = false
    var body: some View {
        VStack(spacing: 20) {
            if zuLange {
                Text("Die Oberfläche startet nicht").font(.title2.bold())
                Text("Mach bitte ein Foto von diesem Text.")
                ScrollView { Text(bruecke.protokoll.joined(separator: "\n")).font(.system(.footnote, design: .monospaced)).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading) }.frame(maxHeight: 320)
                Button("Noch einmal versuchen") { zuLange = false; bruecke.lade(); warte() }.buttonStyle(.bordered).tint(.white).controlSize(.large)
            } else {
                ProgressView().controlSize(.large).tint(.white)
                Text("Raumscanner startet").font(.title2.bold())
                Text("Schritt \(schritt) von 3: " + ["App", "LiDAR-Sensor", "Oberfläche"][schritt - 1])
            }
        }
        .padding(32).frame(maxWidth: 620, maxHeight: .infinity).frame(maxWidth: .infinity)
        .foregroundStyle(.white).background(Color(red: 0.12, green: 0.44, blue: 0.36).ignoresSafeArea()).onAppear(perform: warte)
    }
    private func warte() { DispatchQueue.main.asyncAfter(deadline: .now() + 30) { zuLange = true } }
}
