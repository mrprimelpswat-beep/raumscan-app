import SwiftUI

@main struct RaumscannerApp: App {
    @StateObject private var bruecke = Bruecke()
    var body: some Scene {
        WindowGroup {
            ZStack {
                Kamerabild(messung: bruecke.messung).ignoresSafeArea()
                Oberflaeche(bruecke: bruecke).ignoresSafeArea()
                if !bruecke.bereit { Start(bruecke: bruecke) }
            }
            .persistentSystemOverlays(.hidden)
        }
    }
}

/// Steht da, bis die Oberfläche sich meldet. Klappt das nicht, nennt sie den Grund, statt schwarz zu bleiben.
struct Start: View {
    @ObservedObject var bruecke: Bruecke
    @State private var zuLange = false
    var body: some View {
        VStack(spacing: 20) {
            if zuLange {
                Text("Die Oberfläche startet nicht").font(.title2.bold())
                Text("Mach bitte ein Foto von diesem Text.").foregroundStyle(.secondary)
                ScrollView { Text(bruecke.protokoll.joined(separator: "\n")).font(.system(.footnote, design: .monospaced)).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading) }.frame(maxHeight: 320)
                Button("Noch einmal versuchen") { zuLange = false; bruecke.lade(); warte() }.buttonStyle(.borderedProminent).tint(Color(red: 0.12, green: 0.44, blue: 0.36)).controlSize(.large)
            } else {
                ProgressView().controlSize(.large)
                Text("Raumscanner startet")
            }
        }
        .padding(32).frame(maxWidth: 620, maxHeight: .infinity).frame(maxWidth: .infinity)
        .background(Color(uiColor: .systemBackground)).onAppear(perform: warte)
    }
    private func warte() { DispatchQueue.main.asyncAfter(deadline: .now() + 15) { zuLange = true } }
}
