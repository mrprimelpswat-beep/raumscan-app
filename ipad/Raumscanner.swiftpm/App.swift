import SwiftUI

@main struct RaumscannerApp: App {
    @StateObject private var bruecke = Bruecke()
    var body: some Scene {
        WindowGroup {
            ZStack {
                Kamerabild(messung: bruecke.messung).ignoresSafeArea()
                Oberflaeche(bruecke: bruecke).ignoresSafeArea()
            }
            .persistentSystemOverlays(.hidden)
        }
    }
}
