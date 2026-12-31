import SwiftUI
import ARKit
@main struct RaumscannerApp: App { var body: some Scene { WindowGroup { Text("Probe \(ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth) ? "LiDAR" : "ohne") \(Bundle.main.url(forResource: "probe", withExtension: "js", subdirectory: "Kern") == nil ? "main nil" : "main ok") \(Bundle.module.url(forResource: "probe", withExtension: "js", subdirectory: "Kern") == nil ? "modul nil" : "modul ok")").font(.largeTitle) } } }
