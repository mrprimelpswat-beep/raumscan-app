// Farben aus dem Raumscan auf Wände, Boden, Türen und Fenster übertragen
// Eine Oberfläche ist „RRGGBB:stoff-BREITExHÖHEr#foto“: Farbe, Material, Fugenmaß in mm, Richtung s/q, Foto aus dem Scan. Alles nach der Farbe kann fehlen.
// data: { hoehe (mm), muster: {foto:{pfad,mm}}, raeume: [{x,y,wand,boden,teile:[{p:[x1,y1,x2,y2],stoff}]}], waende: [id], tueren: [{id,blatt,rahmen}], fenster: [{id,rahmen}] }, Farben als RRGGBB
double F(double mm) => mm / 304.8; XYZ ComputeN(Face f, UV uv) => f.ComputeNormal(uv);
var gemacht = new Dictionary<string, int>(); var offen = new List<string>(); var versucht = new HashSet<string>(); void Zaehle(string k) { gemacht.TryGetValue(k, out var n); gemacht[k] = n + 1; }
using (var t = new Transaction(doc, "Oberflächen aus dem Scan"))
{
    var w = t.GetFailureHandlingOptions(); w.SetFailuresPreprocessor(new RvtMcp.Plugin.SafeFailuresPreprocessor()); t.SetFailureHandlingOptions(w); t.Start();
    var stoffe = new FilteredElementCollector(doc).OfClass(typeof(Material)).Cast<Material>().GroupBy(m => m.Name).ToDictionary(g => g.Key, g => g.First().Id);
    var namen = new Dictionary<string, string> { {"putz","Putz"},{"rauputz","Rauputz"},{"raufaser","Raufaser"},{"tapete","Tapete"},{"bretter","Holzbretter"},{"dielen","Dielen"},{"parkett","Parkett"},{"holz","Holz"},{"fliesen","Fliesen"},{"ziegel","Ziegel"},{"naturstein","Naturstein"},{"beton","Beton"},{"estrich","Estrich"},{"teppich","Teppich"},{"linoleum","Linoleum"},{"metall","Metall"},{"glas","Glas"} };
    ElementId Fugen(string art, double b, double h, bool senkrecht)
    { // Modellmuster: Die Fugen haben am Bau und im Plan dieselbe Breite
        var name = "Scan " + namen[art] + " " + b + (h > 0 ? "x" + h : "") + (h > 0 ? "" : senkrecht ? " senkrecht" : " waagrecht"); var da = FillPatternElement.GetFillPatternElementByName(doc, FillPatternTarget.Model, name); if (da != null) return da.Id;
        var L = new List<FillGrid>(); double B = F(b), H = F(h), winkel = senkrecht ? Math.PI / 2 : 0;
        if (h <= 0) L.Add(new FillGrid { Angle = winkel, Origin = new UV(0, 0), Offset = B, Shift = 0 });
        else if (art == "fliesen") { L.Add(new FillGrid { Angle = 0, Origin = new UV(0, 0), Offset = H, Shift = 0 }); L.Add(new FillGrid { Angle = Math.PI / 2, Origin = new UV(0, 0), Offset = B, Shift = 0 }); }
        else { L.Add(new FillGrid { Angle = 0, Origin = new UV(0, 0), Offset = H, Shift = 0 }); var g = new FillGrid { Angle = Math.PI / 2, Origin = new UV(0, 0), Offset = B / 2, Shift = H }; g.SetSegments(new List<double> { H, H }); L.Add(g); } // im Verband
        var m = new FillPattern(name, FillPatternTarget.Model, FillPatternHostOrientation.ToHost); m.SetFillGrids(L); return FillPatternElement.Create(doc, m).Id;
    }
    void Aussehen(Material m, string nr, Color farbe)
    { // für „Realistisch“ und gerenderte Bilder: das echte Foto als Textur, ohne Foto die gescannte Farbe
        var q = nr == "" ? null : data["muster"]?[nr]; var basis = new FilteredElementCollector(doc).OfClass(typeof(AppearanceAssetElement)).Cast<AppearanceAssetElement>().FirstOrDefault(a => { var x = a.GetRenderingAsset(); return x != null && x.FindByName("generic_diffuse") != null; }); if (basis == null) { offen.Add("In „Realistisch“ fehlen die Farben: In diesem Projekt gibt es keine Vorlage dafür."); return; }
        var neu = basis.Duplicate(m.Name); using (var e = new Autodesk.Revit.DB.Visual.AppearanceAssetEditScope(doc))
        {
            var a = e.Start(neu.Id); var d = a.FindByName("generic_diffuse");
            foreach (var n in new[] { "generic_bump_map", "generic_transparency", "generic_cutout_opacity" }) if (a.FindByName(n) is Autodesk.Revit.DB.Visual.AssetProperty v && v.NumberOfConnectedProperties > 0) v.RemoveConnectedAsset(); // Reste der Vorlage
            foreach (var n in new[] { "generic_transparency", "generic_self_illum_luminance" }) if (a.FindByName(n) is Autodesk.Revit.DB.Visual.AssetPropertyDouble v) v.Value = 0;
            if (a.FindByName("common_Tint_toggle") is Autodesk.Revit.DB.Visual.AssetPropertyBoolean ton) ton.Value = false;
            if (q == null) { if (d.NumberOfConnectedProperties > 0) d.RemoveConnectedAsset(); ((Autodesk.Revit.DB.Visual.AssetPropertyDoubleArray4d)d).SetValueAsColor(farbe); }
            else
            {
            if (d.GetSingleConnectedAsset() == null) d.AddConnectedAsset("UnifiedBitmap"); var bild = d.GetSingleConnectedAsset(); ((Autodesk.Revit.DB.Visual.AssetPropertyString)bild.FindByName("unifiedbitmap_Bitmap")).Value = (string)q["pfad"];
            foreach (var n in new[] { "texture_RealWorldScaleX", "texture_RealWorldScaleY" }) if (bild.FindByName(n) is Autodesk.Revit.DB.Visual.AssetPropertyDistance p) p.Value = UnitUtils.Convert((double)q["mm"], UnitTypeId.Millimeters, p.GetUnitTypeId());
            }
            if (a.FindByName("generic_glossiness") is Autodesk.Revit.DB.Visual.AssetPropertyDouble gl) gl.Value = .1; e.Commit(true);
        }
        m.AppearanceAssetId = neu.Id;
    }
    ElementId Stoff(string s)
    {
        var x = System.Text.RegularExpressions.Regex.Match(s, "^([0-9A-Fa-f]{6})(?::([a-z]+)(?:-([0-9]+)(?:x([0-9]+))?)?([sq])?)?(?:#([0-9a-f]{8}))?$"); if (!x.Success) throw new Exception("Unbekannte Oberfläche: " + s); var hex = x.Groups[1].Value;
        int r = Convert.ToInt32(hex.Substring(0, 2), 16), g = Convert.ToInt32(hex.Substring(2, 2), 16), b = Convert.ToInt32(hex.Substring(4, 2), 16); var art = namen.ContainsKey(x.Groups[2].Value) ? x.Groups[2].Value : "";
        double breit = x.Groups[3].Success ? double.Parse(x.Groups[3].Value) : 0, hoch = x.Groups[4].Success ? double.Parse(x.Groups[4].Value) : 0; bool senkrecht = x.Groups[5].Value == "s";
        bool weiss = Math.Min(r, Math.Min(g, b)) >= 238; var name = "Scan " + (art == "" ? "" : namen[art] + " " + (breit > 0 ? breit + (hoch > 0 ? "x" + hoch : senkrecht ? " senkrecht" : " waagrecht") + " " : "")) + (weiss ? "Weiß" : hex.ToUpperInvariant());
        bool da = stoffe.TryGetValue(name, out var id); if (!da) id = Material.Create(doc, name); var m = (Material)doc.GetElement(id); double k = weiss ? 1 : .75; // Revit hellt schattierte Flächen auf
        if (!da) {
        m.UseRenderAppearanceForShading = false; m.Color = weiss ? new Color(255, 255, 255) : new Color((byte)(r * k), (byte)(g * k), (byte)(b * k)); if (art != "") m.MaterialClass = new[] { "bretter", "dielen", "parkett", "holz" }.Contains(art) ? "Holz" : namen[art];
        if (art != "" && breit > 0) { m.SurfaceForegroundPatternId = Fugen(art, breit, hoch, senkrecht); m.SurfaceForegroundPatternColor = new Color((byte)(r * .45), (byte)(g * .45), (byte)(b * .45)); }
        }
        if (m.AppearanceAssetId == ElementId.InvalidElementId && versucht.Add(name)) using (var st = new SubTransaction(doc)) { st.Start(); try { Aussehen(m, x.Groups[6].Value, weiss ? new Color(250, 250, 250) : new Color((byte)r, (byte)g, (byte)b)); st.Commit(); } catch (Exception e) { st.RollBack(); offen.Add("Farbe für „Realistisch“ nicht angelegt: " + e.Message); } }
        return stoffe[name] = id;
    }
    doc.Regenerate();
    double z = F((double)data["hoehe"]) + F(1000);
    var raeume = new Dictionary<long, JToken>(); foreach (var q in (JArray)data["raeume"]) { var raum = doc.GetRoomAtPoint(new XYZ(F((double)q["x"]), F((double)q["y"]), z)); if (raum != null) raeume[raum.Id.Value] = q; else offen.Add("Ein Raum ist nicht geschlossen, seine Wandfarbe fehlt."); }
    foreach (var nr in (JArray)data["waende"])
    {
        if (!(doc.GetElement(new ElementId((long)nr)) is Wall wand)) continue;
        foreach (var seite in new[] { ShellLayerType.Interior, ShellLayerType.Exterior }) foreach (var bezug in HostObjectUtils.GetSideFaces(wand, seite))
        {
            if (!(wand.GetGeometryObjectFromReference(bezug) is Face f)) continue; var bb = f.GetBoundingBox(); var stimmen = new Dictionary<string, int>();
            for (int i = 1; i < 12; i++) for (int j = 1; j < 4; j++)
            {
                var uv = new UV(bb.Min.U + (bb.Max.U - bb.Min.U) * i / 12, bb.Min.V + (bb.Max.V - bb.Min.V) * j / 4); if (!f.IsInside(uv)) continue;
                var p = f.Evaluate(uv) + f.ComputeNormal(uv) * .25; var raum = doc.GetRoomAtPoint(new XYZ(p.X, p.Y, z)); if (raum == null || !raeume.TryGetValue(raum.Id.Value, out var q)) continue;
                var c = (string)q["wand"]; double nah = F(350); foreach (var te in q["teile"] as JArray ?? new JArray()) { var e = te["p"].Select(v => F((double)v)).ToArray(); double dx = e[2] - e[0], dy = e[3] - e[1], l2 = dx * dx + dy * dy, u = l2 > 0 ? Math.Max(0, Math.Min(1, ((p.X - e[0]) * dx + (p.Y - e[1]) * dy) / l2)) : 0, ab = Math.Sqrt(Math.Pow(p.X - e[0] - u * dx, 2) + Math.Pow(p.Y - e[1] - u * dy, 2)), quer = Math.Abs(ComputeN(f, uv).X * dx + ComputeN(f, uv).Y * dy) / Math.Sqrt(Math.Max(l2, 1e-9)); if (ab < nah && quer < .3) { nah = ab; c = (string)te["stoff"]; } }
                if (!string.IsNullOrEmpty(c)) { stimmen.TryGetValue(c, out var n); stimmen[c] = n + 1; }
            }
            if (stimmen.Count == 0) continue; doc.Paint(wand.Id, f, Stoff(stimmen.OrderByDescending(x => x.Value).First().Key)); Zaehle("Wandflächen");
        }
    }
    var boeden = ((JArray)data["raeume"]).Select(q => (string)q["boden"]).Where(c => !string.IsNullOrEmpty(c)).Distinct().ToList();
    if (data["platte"] != null && data["platte"].Type == JTokenType.Integer && doc.GetElement(new ElementId((long)data["platte"])) is Floor platte && boeden.Count > 0)
    {
        if (boeden.Count > 1) offen.Add("Die Räume haben verschiedene Böden, die Platte hat die Farbe des ersten Raums.");
        foreach (var bezug in HostObjectUtils.GetTopFaces(platte)) if (platte.GetGeometryObjectFromReference(bezug) is Face f) { doc.Paint(platte.Id, f, Stoff(boeden[0])); Zaehle("Boden"); }
    }
    // Materialfelder heißen je nach Familie anders: „Türblatt“, „Material_Rahmen“, „Rahmen vertikal“, „Flügel“ …
    string Teil(string n) { n = n.ToLowerInvariant(); if (n.Contains("glas") || n.Contains("beschl") || n.Contains("schwelle") || n.Contains("kollision") || n.Contains("aussen") || n.Contains("außen") || n.Contains("spion") || n.Contains("griff") || n.Contains("stoß")) return ""; if (n.Contains("blatt") || n.Contains("lamelle") || n.Contains("panel")) return "blatt"; if (n.Contains("rahmen") || n.Contains("zarge") || n.Contains("flügel") || n.Contains("pfosten") || n.Contains("stock") || n.Contains("frame")) return "rahmen"; return ""; }
    int Faerbe(Element e, JToken q) { int n = 0; foreach (Parameter p in e.Parameters) { if (p.IsReadOnly || p.StorageType != StorageType.ElementId || p.Definition.GetDataType() != SpecTypeId.Reference.Material) continue; var teil = Teil(p.Definition.Name); var c = teil == "" ? null : (string)q[teil]; if (!string.IsNullOrEmpty(c) && p.Set(Stoff(c))) n++; } return n; }
    foreach (var (liste, art) in new[] { ("tueren", "Türen"), ("fenster", "Fenster") }) foreach (var q in (JArray)data[liste])
    {
        if (q["id"].Type != JTokenType.Integer || !(doc.GetElement(new ElementId((long)q["id"])) is FamilyInstance e)) continue; int n = Faerbe(e, q);
        if (n == 0)
        { // Farbe steckt im Typ: eigener Typ, damit andere Türen unverändert bleiben
            var alt = e.Symbol; var name = alt.Name + " Scan " + q["blatt"] + q["rahmen"]; var neu = alt.Family.GetFamilySymbolIds().Select(i => (FamilySymbol)doc.GetElement(i)).FirstOrDefault(s => s.Name == name) ?? (FamilySymbol)alt.Duplicate(name);
            n = Faerbe(neu, q); if (n > 0) e.Symbol = neu; else if (neu.Id != alt.Id) doc.Delete(neu.Id);
        }
        if (n > 0) Zaehle(art); else offen.Add(alt_(e) + " hat keine Materialfelder, die Farbe bleibt wie in der Familie.");
    }
    string alt_(FamilyInstance e) => e.Symbol.FamilyName;
    if (t.Commit() != TransactionStatus.Committed) return new { success = false, error = "Revit hat die Farben nicht angenommen. Das Modell ist unverändert." };
}
return new { success = true, gefaerbt = gemacht, hinweise = offen.Distinct().ToList() };
