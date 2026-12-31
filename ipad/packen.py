#!/usr/bin/env python3
"""Packt Kern/ in Kern.swift. Swift Playground legt Ordner nicht verlässlich in die App, eingebauter Text ist immer da."""
import base64, textwrap, zlib
from pathlib import Path
hier = Path(__file__).parent
z = ["// Erzeugt von packen.py aus ipad/Kern, nicht von Hand ändern.", "import Foundation", "", "enum Kern {",
     "    /// Datei der Oberfläche, nil wenn es sie nicht gibt.", "    static func datei(_ name: String) -> Data? {",
     "        guard let t = teile[name], let d = Data(base64Encoded: t, options: .ignoreUnknownCharacters) else { return nil }",
     "        return try? (d as NSData).decompressed(using: .zlib) as Data", "    }", "    private static let teile: [String: String] = ["]
for f in sorted((hier / "Kern").iterdir()):
    k = zlib.compressobj(9, zlib.DEFLATED, -15, 9)
    b = base64.b64encode(k.compress(f.read_bytes()) + k.flush()).decode()
    z += [f'        "{f.name}": """', *("        " + s for s in textwrap.wrap(b, 160)), '        """,']
(hier / "Raumscanner.swiftpm" / "Kern.swift").write_text("\n".join(z + ["    ]", "}", ""]), "utf-8")
