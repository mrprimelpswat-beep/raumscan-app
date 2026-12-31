// Farben aus dem Raumscan auf Wände, Boden, Türen und Fenster übertragen
// data: { hoehe (mm), raeume: [{x,y,wand,boden}], waende: [id], tueren: [{id,blatt,rahmen}], fenster: [{id,rahmen}] }, Farben als RRGGBB
double F(double mm) => mm / 304.8;
var gemacht = new Dictionary<string, int>(); var offen = new List<string>(); void Zaehle(string k) { gemacht.TryGetValue(k, out var n); gemacht[k] = n + 1; }
using (var t = new Transaction(doc, "Farben aus dem Scan"))
{
    var w = t.GetFailureHandlingOptions(); w.SetFailuresPreprocessor(new RvtMcp.Plugin.SafeFailuresPreprocessor()); t.SetFailureHandlingOptions(w); t.Start();
    var stoffe = new FilteredElementCollector(doc).OfClass(typeof(Material)).Cast<Material>().GroupBy(m => m.Name).ToDictionary(g => g.Key, g => g.First().Id);
    ElementId Stoff(string hex)
    {
        int r = Convert.ToInt32(hex.Substring(0, 2), 16), g = Convert.ToInt32(hex.Substring(2, 2), 16), b = Convert.ToInt32(hex.Substring(4, 2), 16);
        bool weiss = Math.Min(r, Math.Min(g, b)) >= 238; var name = weiss ? "Scan Weiß" : "Scan " + hex.ToUpperInvariant();
        if (stoffe.TryGetValue(name, out var id)) return id;
        id = Material.Create(doc, name); var m = (Material)doc.GetElement(id); double k = weiss ? 1 : .75; // Revit hellt schattierte Flächen auf
        m.UseRenderAppearanceForShading = false; m.Color = weiss ? new Color(255, 255, 255) : new Color((byte)(r * k), (byte)(g * k), (byte)(b * k)); return stoffe[name] = id;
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
                var c = (string)q["wand"]; if (!string.IsNullOrEmpty(c)) { stimmen.TryGetValue(c, out var n); stimmen[c] = n + 1; }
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
