"""Baut zwei USDZ-Modelle wie aus der Fotoaufnahme (Bild auf Netz), einmal in Metern, einmal in Zentimetern. python modell.py ZIEL"""
import struct, sys, zlib
from pathlib import Path
from pxr import Gf, Sdf, Usd, UsdGeom, UsdShade, UsdUtils
ziel = Path(sys.argv[1]); ziel.mkdir(parents=True, exist_ok=True)
B = 256  # oben links rot, oben rechts grün, unten blau
zeile = lambda y: b"\0" + b"".join(bytes((200, 40, 40) if x < B // 2 else (40, 180, 60)) if y < B // 2 else bytes((40, 60, 200)) for x in range(B))
stueck = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
(ziel / "bild.png").write_bytes(b"\x89PNG\r\n\x1a\n" + stueck(b"IHDR", struct.pack(">IIBBBBB", B, B, 8, 2, 0, 0, 0)) + stueck(b"IDAT", zlib.compress(b"".join(map(zeile, range(B))))) + stueck(b"IEND", b""))
for name, einheit in (("meter", 1.0), ("zenti", 0.01)):
    s = Usd.Stage.CreateNew(str(ziel / f"{name}.usda")); UsdGeom.SetStageUpAxis(s, UsdGeom.Tokens.y); UsdGeom.SetStageMetersPerUnit(s, einheit)
    w = UsdGeom.Xform.Define(s, "/Objekt"); s.SetDefaultPrim(w.GetPrim()); w.AddTranslateOp().Set(Gf.Vec3d(0.5 / einheit, 0, 0)); m = UsdGeom.Mesh.Define(s, "/Objekt/Netz"); n = 30
    m.CreatePointsAttr([Gf.Vec3f(i / n * 2 / einheit, j / n / einheit, 0) for j in range(n + 1) for i in range(n + 1)])
    F = [(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1) for j in range(n) for i in range(n) for a in [j * (n + 1) + i]]
    m.CreateFaceVertexIndicesAttr([x for f in F for x in f]); m.CreateFaceVertexCountsAttr([3] * (2 * len(F))); m.CreateSubdivisionSchemeAttr("none")
    UsdGeom.PrimvarsAPI(m).CreatePrimvar("st", Sdf.ValueTypeNames.TexCoord2fArray, UsdGeom.Tokens.vertex).Set([Gf.Vec2f(i / n, j / n) for j in range(n + 1) for i in range(n + 1)])
    k = UsdShade.Material.Define(s, "/Objekt/Stoff"); p = UsdShade.Shader.Define(s, "/Objekt/Stoff/Flaeche"); p.CreateIdAttr("UsdPreviewSurface"); t = UsdShade.Shader.Define(s, "/Objekt/Stoff/Bild"); t.CreateIdAttr("UsdUVTexture"); t.CreateInput("file", Sdf.ValueTypeNames.Asset).Set("bild.png")
    r = UsdShade.Shader.Define(s, "/Objekt/Stoff/Ort"); r.CreateIdAttr("UsdPrimvarReader_float2"); r.CreateInput("varname", Sdf.ValueTypeNames.Token).Set("st"); t.CreateInput("st", Sdf.ValueTypeNames.Float2).ConnectToSource(r.ConnectableAPI(), "result")
    p.CreateInput("diffuseColor", Sdf.ValueTypeNames.Color3f).ConnectToSource(t.ConnectableAPI(), "rgb"); k.CreateSurfaceOutput().ConnectToSource(p.ConnectableAPI(), "surface"); UsdShade.MaterialBindingAPI.Apply(m.GetPrim()).Bind(k); s.Save()
    assert UsdUtils.CreateNewUsdzPackage(str(ziel / f"{name}.usda"), str(ziel / f"{name}.usdz"))
