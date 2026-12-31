// swift-tools-version: 5.9
import PackageDescription
import AppleProductTypes

let package = Package(
    name: "Raumscanner",
    platforms: [.iOS("17.0")],
    products: [
        .iOSApplication(
            name: "Raumscanner",
            targets: ["Raumscanner"],
            bundleIdentifier: "de.raumscan.ipad",
            displayVersion: "1.0",
            bundleVersion: "1",
            appIcon: .placeholder(icon: .map),
            accentColor: .presetColor(.green),
            supportedDeviceFamilies: [.pad, .phone],
            supportedInterfaceOrientations: [.portrait, .landscapeRight, .landscapeLeft, .portraitUpsideDown(.when(deviceFamilies: [.pad]))],
            capabilities: [
                .camera(purposeString: "Die Kamera misst den Raum und macht Fotos für die Erkennung."),
                .localNetwork(purposeString: "Damit gehen Scans direkt an deinen PC oder Laptop.", bonjourServiceTypes: ["_raumscan._tcp"])
            ]
        )
    ],
    targets: [.executableTarget(name: "Raumscanner", path: ".", resources: [.copy("Kern")])]
)
