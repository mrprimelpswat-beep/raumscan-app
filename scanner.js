// Raumscanner fürs Handy: Raum schwenken oder Ecken antippen, nachmessen, direkt an den eigenen PC schicken. Ins Internet überträgt die Seite nichts.
import { planAus, ordne, laenge, inhalt, bisWand, MOEBEL } from "./scan.js";
import { zeichne, lesen } from "./plan.js";
import { Raumbild } from "./erkennen.js";
import { gekoppelt, einladung, koppeln, trennen, finde, verschicke, postweg } from "./senden.js";
import { knipser, legeFoto, holeFoto, loescheFoto, leereFotos } from "./fotos.js";
const $ = (id) => document.getElementById(id), SPEICHER = "raumscan", NAMEN = ["Wohnen", "Küche", "Bad", "WC", "Flur", "Schlafen", "Kind", "Büro", "HWR", "Abstell"];
const h = (n, w = {}, ...k) => { const e = document.createElement(n); for (const [a, v] of Object.entries(w)) a.startsWith("on") ? (e[a] = v) : v === true ? e.setAttribute(a, "") : v !== false && v != null && e.setAttribute(a, v); e.append(...k.flat().filter((x) => x != null && x !== false)); return e; };
const STAND = "5.6", leer = () => ({ art: "raumscan", v: 1, stand: STAND, titel: "", aussen: .365, waende: {}, raeume: [], runde: null, weg: 0, zeit: new Date().toISOString() });
let scan; try { scan = JSON.parse(localStorage[SPEICHER]); } catch { scan = null; } if (scan?.art !== "raumscan") scan = leer();
const sichern = () => { try { localStorage[SPEICHER] = JSON.stringify(scan); } catch {} }, m2 = (v) => v.toFixed(2).replace(".", ",");
const zahl = (t) => { const v = parseFloat(String(t).replace(",", ".")); return v > 0 ? (v >= 20 ? v / 100 : v) : null; }; // 414,5 gilt als cm

// ---------------------------------------------------------------- Seiten
const seite = (...k) => $("seite").replaceChildren(...k.flat().filter((x) => x instanceof Node));
const KI = "raumscan-ki", ki = () => localStorage[KI] === "ja";
function kiWahl(danach) { // Fotos aus der Wohnung nur nach ausdrücklicher Wahl
  const w = (t, v, haupt) => h("button", { class: haupt ? "haupt" : "", onclick: () => { localStorage[KI] = v; danach(); } }, t);
  seite(h("h1", {}, "Soll die KI mithelfen?"), h("p", {}, "Beim Schwenken entstehen dann Fotos vom Raum. Am PC erkennt Claude darauf Türen, Fenster, Möbel und die Raumart. Du prüfst das Ergebnis, bevor gebaut wird."),
    h("div", { class: "hinweis" }, "Die Fotos stecken in der Scan-Datei. Dein PC schickt sie zur Auswertung an Anthropic, den Anbieter von Claude. Räum weg, was niemand sehen soll, und achte darauf, dass keine Personen im Bild sind."),
    h("div", { class: "stapel" }, w("Mit KI und Fotos", "ja", true), w("Ohne Fotos scannen", "nein")), h("p", { class: "leise" }, "Ohne Fotos erkennt das Handy Wände und Decke trotzdem selbst. Türen, Fenster und Möbel tippst du dann an."));
}
async function start() {
  const geht = await navigator.xr?.isSessionSupported?.("immersive-ar").catch(() => false), n = scan.raeume.length;
  seite(h("h1", {}, "Raumscanner"),
    h("p", {}, "Schwenk das Handy einmal durch jeden Raum. Wände, Ecken und Decke werden dabei von selbst erkannt. Miss danach ein paar Längen nach, dann geht der Grundriss an den Revit-Assistenten."),
    !geht && h("div", { class: "hinweis" }, "Dieses Gerät oder dieser Browser kann nicht scannen. Öffne die Seite in Chrome auf dem Pixel. Fehlt „Google Play-Dienste für AR“, installiere sie im Play Store."),
    antwortKarte(), h("div", { class: "stapel" }, n > 0 && h("button", { class: "haupt", onclick: pruefen }, n === 1 ? "Scan mit 1 Raum öffnen" : `Scan mit ${n} Räumen öffnen`),
      h("button", { class: n ? "" : "haupt", disabled: !geht, onclick: () => { if (n && !confirm("Der gespeicherte Scan wird gelöscht. Neu anfangen?")) return; leereFotos().catch(() => {}); scan = leer(); localStorage[KI] ? kamera() : kiWahl(() => { start(); kamera(); }); } }, "Neuen Scan starten"),
      !n && h("button", { onclick: beispiel }, "Beispiel ansehen")),
    h("section", { class: "stapel" }, h("h2", {}, "So wird es genau"), h("ol", {}, ["Licht an, Vorhänge auf. Kahle weiße Wände sind für die Kamera schwer, viel Licht hilft.", ki() ? "Schwenk an einer Stelle zwei Runden, geh dann ein, zwei große Schritte durch den Raum und schwenk noch einmal. Aus den zwei Blickwinkeln rechnet der PC die Maße." : "Stell dich in die Raummitte und geh beim Schwenken ein, zwei Schritte mit. Nur aus der Bewegung kann das Handy Entfernungen ableiten.", "Schwenk erst oben entlang, wo Wand und Decke sich treffen. Dort stören keine Möbel. Danach einmal tiefer für Türen, Fenster und Möbel.", "Liegt eine Ecke daneben, tippe auf „Ecke berichtigen“ und setz sie neu.", "Scanne alle Räume in einem Durchgang.", "Miss danach je Raum Breite und Länge und je Wandstärke einmal am Türrahmen nach."].map((t) => h("li", {}, t)))),
    pcKarte(),
    h("section", { class: "raum" }, h("h2", {}, "KI-Hilfe"), h("p", {}, ki() ? "An: Beim Schwenken entstehen Fotos. Dein PC lässt sie von Claude auswerten." : localStorage[KI] ? "Aus: Es entstehen keine Fotos. Türen, Fenster und Möbel tippst du an." : "Du wirst vor dem ersten Scan gefragt."), h("button", { onclick: () => kiWahl(start) }, "Ändern")),
    h("p", { class: "leise" }, "Kamera, Fotos und Scan bleiben auf deinem Handy, bis du sie an deinen PC schickst. Das geht verschlüsselt im eigenen WLAN, nicht über das Internet. Stand " + STAND + "."));
}
function eingabe(titel, unter, wert, setze, soll, cm) { // cm: Wandstärken stehen immer in Zentimetern
  const warn = h("div", { class: "warn", role: "alert", hidden: true }), f = h("input", { type: "text", inputmode: "decimal", placeholder: cm ? "cm" : "messen", "aria-label": titel + " gemessen in " + (cm ? "Zentimetern" : "Metern"), value: wert ? String(+(cm ? wert * 100 : wert).toFixed(4)).replace(".", ",") : "" });
  const pr = (v) => { const ab = v && soll ? Math.abs(v - soll) : 0; warn.hidden = !(ab > .15); warn.textContent = `Weicht ${Math.round(ab * 100)} cm vom Scan ab. Richtige Seite gemessen?`; };
  f.onchange = () => { let v = cm ? parseFloat(f.value.replace(",", ".")) / 100 : zahl(f.value); if (cm && !(v >= .03 && v <= 1.2)) v = null; if (f.value && !v) f.value = ""; setze(v); pr(v); sichern(); vorschau(); }; pr(wert);
  return [h("span", {}, titel, h("small", {}, unter)), f, warn, f];
}
function kleinplan(r) { // Raum mit nummerierten Seiten
  const X = r.p.map((q) => q[0]), Y = r.p.map((q) => -q[1]), g = Math.max(Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y)), rand = g * .14, S = "http://www.w3.org/2000/svg", e = (n, w, t) => { const x = document.createElementNS(S, n); for (const k in w) x.setAttribute(k, w[k]); if (t) x.textContent = t; return x; };
  const s = e("svg", { viewBox: `${Math.min(...X) - rand} ${Math.min(...Y) - rand} ${Math.max(...X) - Math.min(...X) + 2 * rand} ${Math.max(...Y) - Math.min(...Y) + 2 * rand}`, "aria-hidden": "true" }); s.append(e("path", { d: "M" + r.p.map((q) => `${q[0]},${-q[1]}`).join("L") + "Z", class: "umriss" }));
  const mx = X.reduce((a, b) => a + b) / X.length, my = Y.reduce((a, b) => a + b) / Y.length;
  s.seiten = r.p.map((a, i) => { const b = r.p[(i + 1) % r.p.length], x = (a[0] + b[0]) / 2, y = -(a[1] + b[1]) / 2, l = e("line", { x1: a[0], y1: -a[1], x2: b[0], y2: -b[1], class: "seite" }); s.append(l); if (r.p.length !== 4 || i < 2) s.append(e("text", { x: x + (mx - x) * .22, y: y + (my - y) * .22 + g * .045, "font-size": g * .13, class: "nr" }, i + 1)); return l; });
  return s;
}
let planFeld, hinweisFeld, ergebnis;
function vorschau() {
  try { ergebnis = planAus(scan); } catch (e) { console.error(e); ergebnis = null; }
  const p = ergebnis && lesen(ergebnis.plan); planFeld?.replaceChildren(p ? zeichne(p) : h("p", { style: "padding:16px" }, "Aus diesen Punkten entsteht kein Grundriss. Bitte den letzten Raum neu scannen."));
  hinweisFeld?.replaceChildren(...(ergebnis?.hinweise ?? []).map((t) => h("div", { class: "hinweis" }, t)));
}
function pruefen() {
  scan.raeume = scan.raeume.map(ordne); if (!scan.raeume.length) return start();
  planFeld = h("div", { class: "plankarte" }); hinweisFeld = h("div", { class: "stapel" }); vorschau();
  const geht = !!navigator.xr;
  seite(h("h1", {}, "Nachmessen"), h("p", {}, "Miss innen von Wand zu Wand. Meter oder Zentimeter, beides geht. Was du einträgst, gilt genau."), planFeld, hinweisFeld,
    ...scan.raeume.map((r, ri) => { const bild = kleinplan(ergebnis?.raeume[ri] ?? r), n = r.p.length, seiten = r.gelb && r.fotos?.length ? [] : n === 4 ? [0, 1] : r.p.map((_, i) => i), m = h("div", { class: "mass" });
      for (const i of seiten) { const l = laenge(r.p, i), [a, f, w, feld] = eingabe(`Seite ${i + 1}`, `Scan ${m2(l)} m`, r.mess?.[i], (v) => { r.mess ??= {}; v ? (r.mess[i] = v) : delete r.mess[i]; }, l); feld.onfocus = () => bild.seiten[i].classList.add("an"); feld.onblur = () => bild.seiten[i].classList.remove("an"); m.append(a, f, w); }
      const [a, f, w] = eingabe("Raumhöhe", r.hs ? `Scan ${m2(r.hs)} m` : "nicht gescannt", r.hm, (v) => { r.hm = v; r.h = v ?? r.hs ?? 2.5; }, r.hs); m.append(a, f, w); if (!seiten.length) m.prepend(h("p", { style: "grid-column:1/-1" }, "Der Plan oben ist nur grob. Der PC berechnet den Grundriss aus den Fotos. Miss hier nur die Raumhöhe, daran stellt er den Maßstab ein."));
      const name = h("input", { value: r.name, "aria-label": "Raumname", list: "namen", onchange: (e) => { r.name = e.target.value.trim() || "Raum"; sichern(); vorschau(); } });
      return h("section", { class: "raum" }, h("header", {}, name, h("button", { onclick: () => { if (!confirm(`${r.name} löschen?`)) return; for (const f of r.fotos ?? []) loescheFoto(f.id).catch(() => {}); scan.raeume.splice(ri, 1); scan.waende = Object.fromEntries(Object.entries(scan.waende).flatMap(([k, v]) => { const [x, y] = k.split("-").map(Number); return x === ri || y === ri ? [] : [[`${x - (x > ri)}-${y - (y > ri)}`, v]]; })); sichern(); pruefen(); } }, "Löschen")), h("div", { class: "innen" }, bild, m),
        r.moebel?.length > 0 && h("div", { class: "stuecke" }, r.moebel.map((x, i) => h("button", { "aria-label": `${x.art} entfernen`, onclick: () => { r.moebel.splice(i, 1); sichern(); const y = scrollY; pruefen(); scrollTo(0, y); } }, x.art + " ✕"))), r.fotos?.length > 0 && fotoreihe(r)); }),
    scan.raeume.some((r) => r.moebel?.length || r.fotos?.length) ? h("section", { class: "raum" }, h("h2", {}, "Wie soll gezeichnet werden?"), h("div", { class: "zwei" }, [["leer", "Aufgeräumt"], ["moebel", "Mit Möbeln"]].map(([w, t]) => h("button", { "aria-pressed": String((scan.zeigen ?? "leer") === w), onclick: (e) => { scan.zeigen = w; for (const k of e.target.parentNode.children) k.setAttribute("aria-pressed", String(k === e.target)); sichern(); vorschau(); } }, t))), h("p", {}, "Die Raummaße sind in beiden Fällen gleich. Du kannst es am PC noch ändern."))
      : h("p", {}, "Gezeichnet werden leere Räume. Sollen Möbel in den Plan, nimm sie beim Scannen nach den Türen und Fenstern mit auf."),
    h("section", { class: "raum" }, h("h2", {}, "Wandstärken"), h("p", {}, "In Zentimetern, am Tür- oder Fensterrahmen, mit Putz."), h("div", { class: "mass" }, ...eingabe("Außenwand", "sonst 36,5 cm", scan.aussen === .365 && !scan.aussenM ? null : scan.aussen, (v) => { scan.aussenM = !!v; scan.aussen = v ?? .365; }, null, true).slice(0, 3),
      ...(ergebnis?.zwischen ?? []).flatMap((z) => eingabe(`${z.von} / ${z.bis}`, `geschätzt ${String(Math.round(z.d * 200) / 2).replace(".", ",")} cm`, scan.waende[z.k], (v) => { v ? (scan.waende[z.k] = v) : delete scan.waende[z.k]; }, null, true).slice(0, 3)))),
    h("label", { class: "stapel" }, h("h2", {}, "Name des Scans"), h("input", { value: scan.titel, placeholder: "z. B. Bestand EG", onchange: (e) => { scan.titel = e.target.value.trim(); sichern(); } })),
    h("datalist", { id: "namen" }, NAMEN.map((n) => h("option", { value: n }))),
    h("div", { class: "stapel" }, h("button", { class: "haupt", onclick: schicken }, gekoppelt() ? "An den PC schicken" : "Als Datei teilen"), h("p", { role: "status", id: "gesendet" }, gekoppelt() ? "Der Plan öffnet sich am PC von selbst." : "Bequemer geht es gekoppelt: am PC im Revit-Assistenten auf „Handy verbinden“ klicken und den QR-Code scannen."), gekoppelt() && h("button", { onclick: teilen }, "Als Datei teilen"), geht && h("button", { onclick: () => kamera(true) }, "Weitere Räume scannen"), h("button", { onclick: start }, "Zur Startseite")));
  scrollTo(0, 0);
}
function fotoreihe(r) {
  const reihe = h("div", { class: "fotos" }), titel = h("p", {}); const zahlen = () => (titel.textContent = r.fotos.length ? `${r.fotos.length} Fotos für die Erkennung. Tippe eins an, um es zu löschen.` : "Keine Fotos."); zahlen();
  for (const f of r.fotos) holeFoto(f.id).then((b) => { if (!b) return; const k = h("button", { "aria-label": "Foto löschen", onclick: () => { if (!confirm("Dieses Foto löschen?")) return; r.fotos = r.fotos.filter((x) => x !== f); loescheFoto(f.id).catch(() => {}); sichern(); k.remove(); zahlen(); } }, h("img", { src: b, alt: "" })); reihe.append(k); }).catch(() => {});
  return h("div", { class: "stapel" }, titel, reihe);
}
async function paket() {
  const fotos = {}; for (const f of scan.raeume.flatMap((r) => r.fotos ?? [])) { const b = await holeFoto(f.id).catch(() => null); if (b) fotos[f.id] = b; } sichern();
  return { name: `Raumscan_${(scan.titel || "Bestand").replace(/[^\wäöüÄÖÜß-]+/g, "-")}_${new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "")}.txt`, text: JSON.stringify({ ...scan, ...(Object.keys(fotos).length && { fotos }) }) };
}
async function schicken(e) {
  if (!gekoppelt()) return teilen(); const k = e?.target; if (k) k.disabled = true; $("gesendet").textContent = "Wird verschlüsselt …";
  try { await verschicke(await paket()); } catch { $("gesendet").textContent = "Der Scan ließ sich nicht verpacken. Ist der Speicher voll? Nimm „Als Datei teilen“."; } if (k) k.disabled = false;
}
async function teilen() {
  const { name, text } = await paket(), datei = new File([text], name, { type: "text/plain" });
  try { if (navigator.canShare?.({ files: [datei] })) { await navigator.share({ files: [datei], title: name }); $("gesendet").textContent = "Weitergegeben. Am PC die Datei in das Fenster des Revit-Assistenten ziehen."; return; } } catch (e) { if (e.name === "AbortError") return; }
  const a = h("a", { href: URL.createObjectURL(datei), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); $("gesendet").textContent = `Als ${name} in „Downloads“ gespeichert. Zieh die Datei am PC in das Fenster des Revit-Assistenten.`;
}
// ---------------------------------------------------------------- Verbindung zum PC
const ANTWORT = "raumscan-antwort"; let postText = "";
const pcKarte = () => h("section", { class: "raum" }, h("h2", {}, "Dein PC"), ...(gekoppelt() ? [h("p", { id: "pc-stand", role: "status" }, postText || "Gekoppelt. Scans gehen direkt an den Revit-Assistenten."), h("div", { class: "zwei" }, h("button", { onclick: pcPruefen }, "Verbindung prüfen"), h("button", { onclick: () => { if (confirm("Die Verbindung zum PC löschen? Zum Verbinden brauchst du dann wieder den QR-Code.")) { trennen(); start(); } } }, "Trennen"))] : [h("p", {}, "Noch nicht gekoppelt. Klick am PC im Revit-Assistenten auf „Handy verbinden“ und halte die Kamera-App auf den QR-Code. Danach gehen Scans direkt an den PC.")]));
async function pcPruefen() { const p = $("pc-stand"); p.textContent = "Suche den PC …"; try { await finde(); p.textContent = "Der PC antwortet. Alles bereit."; } catch (e) { p.textContent = e.message; } }
function antwortKarte() { // was der PC auf den Fotos erkannt hat
  let a = null; try { a = JSON.parse(localStorage[ANTWORT]); } catch {} if (!a) return null; const plan = a.plan && lesen(a.plan);
  return h("section", { class: "raum", id: "antwort" }, h("h2", {}, a.fehler ? "Der PC konnte den Scan nicht öffnen" : "Vom PC erkannt"), plan && h("div", { class: "plan" }, zeichne(plan, { klein: true })), h("ul", {}, (a.fehler ? [a.fehler] : a.hinweise ?? []).map((x) => h("li", {}, String(x)))), h("button", { onclick: (e) => { delete localStorage[ANTWORT]; e.target.closest("section").remove(); } }, "Ausblenden"));
}
postweg((text, antwort) => {
  postText = text; for (const i of ["gesendet", "pc-stand"]) if ($(i)) $(i).textContent = text; if (!antwort) return; try { localStorage[ANTWORT] = JSON.stringify(antwort); } catch {}
  $("antwort")?.remove(); const k = antwortKarte(), wo = $("gesendet"); if (k && wo) wo.after(k); else if (k && !xr) start();
});
function verbinden(neu) {
  const los = async (e) => { e.target.disabled = true; $("pc-stand").textContent = "Verbinde … Fragt Chrome nach Geräten im lokalen Netzwerk, tippe auf „Zulassen“."; try { await finde(neu); koppeln(neu); $("pc-stand").textContent = "Verbunden."; navigator.vibrate?.(40); setTimeout(start, 900); } catch (x) { $("pc-stand").textContent = x.message; e.target.disabled = false; e.target.textContent = "Noch einmal versuchen"; } };
  seite(h("h1", {}, "Mit deinem PC verbinden?"), h("p", {}, "Danach schickt ein Tipp den Raumscan direkt an den Revit-Assistenten. Beide Geräte müssen im selben WLAN oder Heimnetz sein."), h("div", { class: "hinweis" }, "Verbinde nur, wenn du den QR-Code gerade selbst an deinem PC geöffnet hast."), h("p", { id: "pc-stand", role: "status" }), h("div", { class: "stapel" }, h("button", { class: "haupt", onclick: los }, "Verbinden"), h("button", { onclick: start }, "Abbrechen")));
}
function beispiel() {
  const w = (k, a, b) => ({ art: "fenster", k, a, b, bruestung: .9, hoch: 1.26 }), t = (k, a, b) => ({ art: "tuer", k, a, b });
  scan = { ...leer(), titel: "Beispiel", zeigen: "moebel", raeume: [{ name: "Wohnen", moebel: [{ art: "Sofa", a: [3.15, 3], b: [3.16, 5.2] }, { art: "Tisch", a: [1.5, 1], b: [2.9, 1], c: [2.9, 1.8] }, { art: "Schrank", a: [.6, 5.6], b: [2.6, 5.6] }], h: 2.52, hs: 2.52, p: [[0, 0], [4.09, .03], [4.06, 6.21], [-.02, 6.2]], mess: {}, oeff: [w(3, [0, 4], [0, 2]), t(1, [4.1, .7], [4.1, 1.6])] }, { name: "Flur", h: 2.5, hs: 2.5, p: [[4.24, .02], [7.2, 0], [7.22, 2.1], [4.25, 2.12]], mess: {}, oeff: [t(0, [5, 0], [6, 0])] }, { name: "Bad", h: 2.51, hs: 2.51, p: [[4.26, 2.25], [7.2, 2.24], [7.21, 6.2], [4.24, 6.22]], mess: {}, oeff: [w(2, [6.4, 6.2], [5.4, 6.2]), t(0, [5, 2.2], [5.9, 2.2])] }] }; pruefen();
}

// ---------------------------------------------------------------- Kamera
// Weltkoordinaten: x, y oben, z. Plan: x, -z. Sobald der Boden bekannt ist, zählt der Schnitt des Zielstrahls mit Boden oder Wand, das ist ruhiger als einzelne AR-Treffer.
let xr = null;
const mal = (m, v) => [0, 1, 2, 3].map((i) => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i] * (v[3] ?? 1));
async function kamera(weiter = false) {
  let s; try { s = await navigator.xr.requestSession("immersive-ar", { requiredFeatures: ["hit-test", "local", "dom-overlay"], optionalFeatures: ["anchors", "depth-sensing", ...(ki() ? ["camera-access"] : [])], depthSensing: { usagePreference: ["cpu-optimized"], dataFormatPreference: ["luminance-alpha", "float32"] }, domOverlay: { root: $("ar") } }); }
  catch (e) { return alert(e.name === "NotAllowedError" ? "Bitte erlaube die Kamera für diese Seite und tippe noch einmal." : "Der Scan startet nicht. Prüfe im Play Store, ob „Google Play-Dienste für AR“ aktuell ist."); }
  const gl = document.createElement("canvas").getContext("webgl", { xrCompatible: true, alpha: true }); await gl.makeXRCompatible?.();
  s.updateRenderState({ baseLayer: new XRWebGLLayer(s, gl) });
  const raum = await s.requestReferenceSpace("local"), quelle = await s.requestHitTestSource({ space: await s.requestReferenceSpace("viewer") });
  $("ar").hidden = false; $("seite").hidden = true;
  xr = { s, boden: null, treffer: [], p: [], ziel: null, modus: weiter && scan.raeume.length ? "anker" : "boden", art: "tuer", halb: [], verdeckt: null, letzte: null, raum: null, drehung: null, anker: [], tiefer: [], spur: [], oben: false, decke: null, fuss: null, moebel: null, halte: [], wunsch: [], hand: false, tiefe: s.enabledFeatures ? s.enabledFeatures.includes("depth-sensing") : true, knips: ki() ? knipser(s, gl) : null, dreht: 0, ohne: 0 };
  scan.technik = { browser: navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0] ?? "", kann: [...(s.enabledFeatures ?? [])], kamera: null, ki: ki(), knips: !!xr.knips, raeume: scan.technik?.raeume ?? [] }; // hilft bei der Fehlersuche
  $("ar").onbeforexrselect = (e) => e.preventDefault();
  s.addEventListener("end", () => { $("ar").hidden = true; $("seite").hidden = false; xr = null; sichern(); scan.raeume.length ? pruefen() : start(); });
  leiste();
  const bild = (_, f) => { // ein Kamerabild
     if (!xr) return; s.requestAnimationFrame(bild); const l = s.renderState.baseLayer; gl.bindFramebuffer(gl.FRAMEBUFFER, l.framebuffer); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const lage = f.getViewerPose(raum); if (!lage) { xr.ziel = null; return hinweis("Die Kamera hat die Orientierung verloren. Langsam über den Boden schwenken."); }
    halten(f, raum); platzHalten(f, raum); const v = lage.views[0], t = v.transform.position, m = v.transform.matrix, o = [t.x, t.y, t.z], r = [-m[8], -m[9], -m[10]];
    if (xr.letzte) scan.weg += Math.min(Math.hypot(o[0] - xr.letzte[0], o[2] - xr.letzte[2]), .5); xr.letzte = o;
    const hit = f.getHitTestResults(quelle)[0]?.getPose(raum)?.transform; zielen(o, r, hit && { y: hit.position.y, oben: hit.matrix[5] }); schauen(f, v, m, o, r); malen(v); };
  s.requestAnimationFrame(bild);
}
// Anker: Verbessert ARCore unterwegs seine Karte, wandern die gesetzten Punkte mit. Ohne Anker rutschen die Ecken im Bild weg.
const anker = (q, hoehe, an) => { const w = zurueckdrehen(q); xr.wunsch.push({ w: [w[0], xr.boden + hoehe, -w[1]], an }); };
const raumAnkern = (r) => { const n = r.p.length, s = Math.max(1, Math.ceil(n / 4)); for (let i = 0; i < n; i += s) anker(r.p[i], 0, r); };
const loslassen = (an) => { xr.wunsch = xr.wunsch.filter((x) => x.an !== an); xr.halte = xr.halte.filter((x) => { if (x.an !== an) return true; try { x.a.delete?.(); } catch {} return false; }); };
function halten(f, raum) {
  if (f.createAnchor && xr.boden !== null) for (const { w, an } of xr.wunsch.splice(0)) try { const X = xr; f.createAnchor(new XRRigidTransform({ x: w[0], y: w[1], z: w[2] }), raum).then((a) => X.halte.push({ a, an, v: null }), () => {}); } catch {}
  const hoch = [], je = new Map();
  for (const x of xr.halte) { const p = f.getPose?.(x.a.anchorSpace, raum)?.transform.position; if (!p) continue; const q = [...drehen([p.x, -p.z]), p.y]; if (!x.v) { x.v = q; continue; } x.n = q; hoch.push(q[2] - x.v[2]); (je.get(x.an) ?? je.set(x.an, []).get(x.an)).push(x); }
  if (!hoch.length) return; const dh = hoch.sort((a, b) => a - b)[hoch.length >> 1]; if (Math.abs(dh) > .002) { xr.boden += dh; xr.treffer = xr.treffer.map((y) => y + dh); for (const x of xr.halte) if (x.v) x.v[2] += dh; }
  for (const [an, L] of je) {
    const n = L.length, a = [0, 1].map((k) => L.reduce((s, x) => s + x.v[k], 0) / n), b = [0, 1].map((k) => L.reduce((s, x) => s + x.n[k], 0) / n); if (!L.some((x) => Math.hypot(x.n[0] - x.v[0], x.n[1] - x.v[1]) > .002)) continue;
    let c = 0, s = 0; for (const x of L) { const p = [x.v[0] - a[0], x.v[1] - a[1]], q = [x.n[0] - b[0], x.n[1] - b[1]]; c += p[0] * q[0] + p[1] * q[1]; s += p[0] * q[1] - p[1] * q[0]; } const w = n > 1 ? Math.atan2(s, c) : 0; c = Math.cos(w); s = Math.sin(w);
    const f2 = (q) => { const x = q[0] - a[0], y = q[1] - a[1]; q[0] = b[0] + x * c - y * s; q[1] = b[1] + x * s + y * c; }; for (const x of L) f2(x.v);
    if (!an.p) { f2(an); continue; }
    for (const q of [...an.p, ...an.oeff.flatMap((o) => [o.a, o.b]), ...(an.moebel ?? []).flatMap((m) => [m.a, m.b, m.c].filter(Boolean)), ...(an.fotos ?? []).map((o) => o.o), ...(an === xr.raum ? [...xr.halb.map((z) => z.q), ...(xr.moebel?.p ?? [])] : [])]) f2(q);
    for (const o of an.fotos ?? []) for (const k of [0, 3, 6]) { const [x, y] = [o.m[k], o.m[k + 1]]; o.m[k] = x * c - y * s; o.m[k + 1] = x * s + y * c; }
  }
}
// Jeder Standpunkt hat einen eigenen Anker. Verschiebt ARCore später seine Karte, rücken die dort gemachten Fotos mit.
function platzHalten(f, raum) {
  const X = xr, p = X.platzAnker; if (!p) return; if (p.wunsch && f.createAnchor) { const w = p.wunsch; p.wunsch = null; try { f.createAnchor(new XRRigidTransform({ x: w[0], y: w[1], z: w[2] }), raum).then((a) => (p.a = a), () => {}); } catch {} }
  for (const q of X.plaetze) { const m = q.a && f.getPose?.(q.a.anchorSpace, raum)?.transform.matrix; if (m) { q.jetzt = [...m]; q.erst ??= q.jetzt; } }
}
const starr = (A, B, k) => [0, 1, 2].map((i) => A[i] * B[k] + A[4 + i] * B[k + 1] + A[8 + i] * B[k + 2] + (k === 12 ? A[12 + i] : 0)), umkehr = (A) => { const t = [0, 1, 2].map((i) => -(A[i * 4] * A[12] + A[i * 4 + 1] * A[13] + A[i * 4 + 2] * A[14])); return [A[0], A[4], A[8], 0, A[1], A[5], A[9], 0, A[2], A[6], A[10], 0, ...t, 1]; };
const mit = (A, B) => [0, 4, 8, 12].flatMap((k) => [...starr(A, B, k), k === 12 ? 1 : 0]);
/** Neue Bodenhöhe aus AR-Treffern. Schon getippte Ecken rücken auf ihrem Zielstrahl mit, sonst säßen sie schief. */
function bodenNeu(neu) { const d = neu - xr.boden; if (Math.abs(d) < .003) return; for (const q of xr.p) if (q.o) { const f = (q.ho - d) / q.ho; q[0] = q.o[0] + (q[0] - q.o[0]) * f; q[1] = q.o[1] + (q[1] - q.o[1]) * f; q.ho -= d; } xr.boden = neu; }

// ---------------------------------------------------------------- Schwenken: Raum von selbst erkennen
const notiz = (grund) => { const e = xr.erkannt; scan.technik?.raeume.push({ grund, tiefe: xr.bild?.n ?? 0, ohne: xr.ohne, fehler: xr.fehler, wand: xr.bild?.w.length ?? 0, decke: xr.bild?.decke.length ?? 0, offen: xr.bild?.grund, ecken: e?.p.length, gelb: gelb(), fotos: xr.fotos?.length ?? 0, plaetze: xr.platz, boden: xr.boden, roh: xr.roh, sekunden: Math.round((performance.now() - (xr.seit ?? 0)) / 1000) }); };
function neuerRaum() { for (const f of xr.fotos ?? []) loescheFoto(f.id).catch(() => {}); platzWeg(); Object.assign(xr, { platz: 1, gehen: false, plaetze: [], platzAnker: null, gemeldet: false, scharf: new Map(), raum: null, p: [], halb: [], treffer: [], tiefer: [], oben: false, decke: null, bild: null, erkannt: null, fotos: [], sicht: new Set(), roh: [], modus: (xr.tiefe || xr.knips) && !xr.hand ? "schwenk" : "ecken" }); xr.ohne = 0; if (xr.modus === "schwenk") { xr.bild = new Raumbild(); xr.seit = performance.now(); } leiste(); }
const gelb = () => xr.erkannt?.sicher.filter((x) => !x).length ?? 0, zaehl = (art) => [...xr.sicht].filter((k) => k[0] === art).length, unten = () => zaehl("u"), oben = () => zaehl("o");
// Mit KI rechnet der PC den Grundriss aus den Fotos. Von zwei Standpunkten aus passt der Maßstab, deshalb zählen Fotos und nicht die Tiefenmessung.
const SCHRITT = 1, MEHR = 4, wandGut = () => xr.erkannt && xr.erkannt.ruhig > 1 && xr.erkannt.decke > 2 && !gelb(), rundeOben = () => (xr.knips ? oben() > 11 : wandGut()), rundeFertig = () => rundeOben() && (xr.platz > 1 || unten() > 11), schwenkFertig = () => (xr.knips ? xr.platz > 1 && rundeFertig() : wandGut());
const platzWeg = () => { for (const p of xr.plaetze ?? []) try { p.a?.delete?.(); } catch {} };
/** Ein Foto je Blickrichtung, bis zu viermal ersetzt, wenn ein deutlich schärferes gelingt. */
function knipsen(v, m, o, r, t) {
  if (!xr.knips || !v.camera || xr.dreht > .5 || Math.abs(r[1]) > .75 || xr.gehen || xr.laeuft || t - (xr.fz ?? 0) < 90) return;
  const lage = r[1] < -.12 ? "u" : r[1] > .2 ? "o" : "", w = (Math.atan2(r[2], r[0]) / (Math.PI / 6) + 12) % 12, k = lage + Math.floor(w); if (!lage || Math.abs((w % 1) - .5) > .38 || (xr.modus === "fotos" ? lage !== "u" : xr.platz > 1 && lage !== "o")) return;
  const alt = xr.scharf.get(k); if (alt?.n > 4) return; xr.fz = t;
  try {
    const s = xr.knips.schaerfe(v.camera) * (1 - Math.abs((w % 1) - .5) * .4); if (alt && s < alt.s * 1.12) return; const b = xr.knips.bild(v.camera); if (!b) return;
    if (scan.technik) scan.technik.kamera = [v.camera.width, v.camera.height]; if (!xr.platzAnker) { xr.platzAnker = { a: null, wunsch: o, o }; xr.plaetze.push(xr.platzAnker); }
    const id = Date.now().toString(36) + k, X = xr, an = xr.platzAnker, neu = { id, platz: xr.platz, an, dann: an.jetzt, M: [...m], P: [0, 5, 8, 9].map((i) => v.projectionMatrix[i]) }, S = xr.scharf, sicht = xr.sicht; S.set(k, { s, n: (alt?.n ?? 0) + 1, id }); X.laeuft = true;
    b.then((bild) => legeFoto(id, bild)).then(() => { sicht.add(k); if (X.sicht !== sicht && !X.plaetze.includes(an)) return loescheFoto(id); if (alt) { X.fotos = X.fotos.filter((x) => x.id !== alt.id); loescheFoto(alt.id).catch(() => {}); } X.fotos.push(neu); }).catch(() => (X.knips = null)).finally(() => (X.laeuft = false));
  } catch { xr.knips = null; }
}
const weiterGehen = () => { Object.assign(xr, { gehen: true, gemeldet: false }); leiste(); };
function gehen(o) { // zum nächsten Standpunkt führen, mindestens einen Meter weg von allen bisherigen
  const fehlt = SCHRITT - Math.min(...xr.plaetze.map((p) => Math.hypot(o[0] - p.o[0], o[2] - p.o[2]))); if (fehlt > 0) return fehlt;
  Object.assign(xr, { gehen: false, platz: xr.platz + 1, platzAnker: null, sicht: new Set(), scharf: new Map() }); navigator.vibrate?.(40); leiste(); return 0;
}
function schauen(f, v, m, o, r) {
  const t = performance.now(); if (xr.vor) { const w = Math.acos(Math.min(1, r[0] * xr.vor.r[0] + r[1] * xr.vor.r[1] + r[2] * xr.vor.r[2])) / Math.max(.004, (t - xr.vor.t) / 1000); xr.dreht += (w - xr.dreht) * .25; } xr.vor = { t, r };
  if (!["schwenk", "fotos"].includes(xr.modus)) return; const tief = xr.modus === "schwenk" && !xr.bild.n && t - xr.seit > 5000 && !xr.knips ? "Noch keine Tiefenbilder. Geh ein, zwei Schritte zur Seite, dabei weiter schwenken." : "";
  if (xr.modus === "schwenk" && xr.dreht < 1.1 && t - (xr.tz ?? 0) > 130) {
    xr.tz = t; let d = null; try { d = f.getDepthInformation?.(v); } catch (x) { xr.fehler = x.name; }
    if (d) { const lies = (x, y) => d.getDepthInMeters(x, y), P = v.projectionMatrix, e = lies(.5, .05); xr.bild.dazu(lies, m, P); if (xr.bild.n % 6 === 1 && xr.roh.length < 48) xr.roh.push({ M: [...m].map((v) => +v.toFixed(3)), P: [0, 5, 8, 9].map((i) => +P[i].toFixed(3)), t: Array.from({ length: 192 }, (_, i) => Math.round(lies(((i % 12) + .5) / 12, (Math.floor(i / 12) + .5) / 16) * 100)).join(" ") }); /* für die Fehlersuche: 12 × 16 Tiefen in cm */ if (e > .2) { const h = o[1] + m[5] * ((.9 + P[9]) * e) / P[5] - m[9] * e - xr.boden; xr.hoch = (xr.hoch ?? h) * .8 + h * .2; } } else xr.ohne++;
    if (!xr.knips && (xr.fehler || (!xr.bild.n && t - xr.seit > 20000))) { notiz(xr.fehler ? "Tiefe gesperrt" : "keine Tiefenbilder"); xr.tiefe = !xr.fehler; xr.hand = true; neuerRaum(); return melde("Das Handy liefert keine Tiefenbilder. Bitte die Ecken antippen."); }
  }
  knipsen(v, m, o, r, t);
  if (xr.modus === "fotos") { const n = unten(), k = n > 11 ? "Fotos übernehmen" : n ? "Schon jetzt übernehmen" : "Schwenken …", ti = n > 11 ? "Alle Richtungen fotografiert" : `Schwenk einmal rundum, leicht nach unten (${n} von 12 Fotos)`; if ($("ar-titel").textContent !== ti) $("ar-titel").textContent = ti; if ($("ar-haupt").textContent !== k) $("ar-haupt").textContent = k; $("ar-haupt").disabled = !n; return hinweis(xr.dreht > .5 ? "Etwas langsamer, sonst werden die Fotos unscharf." : r[1] > -.12 ? "Halte das Handy etwas tiefer." : ""); }
  if (t - (xr.uz ?? 0) > Math.max(1400, (xr.dauer ?? 0) * 6) && xr.bild.n > 12) {
    xr.uz = t; let e = null; try { e = xr.bild.umriss(xr.boden); } catch (x) { console.warn(x); } xr.dauer = performance.now() - t; const a = xr.erkannt;
    if (e) { const gleich = a?.p.length === e.p.length && e.p.every((q) => a.p.some((b) => Math.hypot(q[0] - b[0], q[1] - b[1]) < .07)); xr.erkannt = { ...e, ruhig: gleich ? a.ruhig + 1 : 0 }; if (!xr.knips && schwenkFertig() && !xr.gemeldet) { xr.gemeldet = true; navigator.vibrate?.([30, 60, 30]); } }
  }
  if (xr.knips && !xr.gehen && xr.platz < 2 && rundeFertig()) { navigator.vibrate?.([30, 60, 30]); weiterGehen(); } if (xr.knips && schwenkFertig() && !xr.gemeldet) { xr.gemeldet = true; navigator.vibrate?.([30, 60, 30]); leiste(); }
  const fehlt = xr.gehen ? gehen(o) : 0, fertig = schwenkFertig() && !xr.gehen, reicht = xr.knips && (xr.platz > 1 || (oben() > 8 && unten() > 6)), n = xr.erkannt?.p.length;
  const titel = xr.knips ? (xr.gehen ? `Geh jetzt schräg durch den Raum, noch ${Math.max(1, Math.ceil(fehlt * 10)) * 10} cm` : fertig ? "Fotos vollständig, der PC berechnet den Raum" : xr.platz > 1 ? `Runde ${xr.platz + 1}: von hier noch einmal Wand und Decke (${oben()} von 12 Fotos)` : !rundeOben() ? `Runde 1: Kante zwischen Wand und Decke (${oben()} von 12 Fotos)` : `Runde 2: etwas nach unten, Boden und Türen (${unten()} von 12 Fotos)`) : !n ? "Schwenk langsam rundum, dort wo Wand und Decke sich treffen" : !wandGut() ? `${n - gelb()} von ${n} Wänden sicher. Schwenk ${gelb() ? "zu den gelben" : "langsam weiter"}` : "Raum erkannt";
  const kn = fertig ? "Raum übernehmen" : xr.knips && !reicht ? "Schwenken …" : xr.knips || n ? "Schon jetzt übernehmen" : "Raum wird erkannt …"; if ($("ar-titel").textContent !== titel) $("ar-titel").textContent = titel; if ($("ar-haupt").textContent !== kn) $("ar-haupt").textContent = kn; $("ar-haupt").disabled = xr.knips ? !reicht : !n; $("ar-haupt").classList.toggle("haupt", (!xr.knips && !n) || fertig);
  if (xr.gehen) return hinweis("Vom zweiten Standpunkt aus stimmen die Maße viel genauer. Ist kein Platz, übernimm den Raum schon jetzt.");
  const falsch = !xr.knips || fertig ? "" : !rundeOben() ? (r[1] < .2 ? "Höher halten: Die Kante zwischen Wand und Decke muss im Bild sein." : "") : r[1] > -.12 ? "Etwas tiefer halten, der Boden soll mit ins Bild." : "";
  const niedrig = !xr.knips && !wandGut() && t - xr.seit > 5000 && xr.hoch < (xr.erkannt ? xr.erkannt.decke - .25 : 2.2);
  hinweis(tief || falsch ? tief || falsch : niedrig ? "Höher halten: Die Kante zwischen Wand und Decke muss im Bild sein." : xr.dreht > (xr.knips && !fertig ? .5 : 1.1) ? "Etwas langsamer schwenken, sonst werden die Fotos unscharf." : "");
}
const fotoLage = () => { const ach = (x, y, z) => { const a = drehen([x, -z]), n = drehen([0, 0]); return [a[0] - n[0], a[1] - n[1], y]; }; return xr.fotos.map(({ id, platz, an, dann, M: roh, P }) => { const M = an?.jetzt ? mit(mit(an.jetzt, umkehr(dann ?? an.erst)), roh) : roh; return { id, platz, o: [...drehen([M[12], -M[14]]), M[13] - xr.boden], m: [...ach(M[0], M[1], M[2]), ...ach(M[4], M[5], M[6]), ...ach(M[8], M[9], M[10])], P }; }); };
function uebernehmen() {
  let e = xr.erkannt, grob = !e; if (!e && !xr.fotos.length) return; notiz("übernommen");
  if (!e) { const o = xr.fotos[0]?.M ?? [], x = o[12] ?? 0, y = -(o[14] ?? 0); e = { decke: 2.5, p: [[x - 2, y - 2], [x + 2, y - 2], [x + 2, y + 2], [x - 2, y + 2]] }; } // Platzhalter, bis der PC die Fotos ausgewertet hat
  const r = { name: "Raum " + (scan.raeume.length + 1), auto: true, gelb: grob ? 4 : wandGut() ? 0 : gelb() || 1, h: +e.decke.toFixed(3), hs: +e.decke.toFixed(3), p: e.p.map((q) => [...drehen(q).map((v) => +v.toFixed(4)), scan.weg]), mess: {}, oeff: [], ...(xr.fotos.length && { fotos: fotoLage() }) };
  xr.raum = r; xr.decke = e.decke; scan.raeume.push(r); raumAnkern(r); xr.bild = xr.erkannt = null; xr.fotos = []; platzWeg(); Object.assign(xr, { plaetze: [], platzAnker: null, gehen: false }); $("ar-haupt").classList.add("haupt"); xr.modus = "name"; sichern(); leiste(); if (r.gelb) melde("Die Linien im Bild sind nur grob. Den Grundriss berechnet der PC aus den Fotos.");
}
const drehen = (q, ohne) => { const d = xr.drehung; return !d || ohne ? q : [q[0] * d.c - q[1] * d.s + d.x, q[0] * d.s + q[1] * d.c + d.y]; }, zurueckdrehen = (q) => { const d = xr.drehung; if (!d) return q; const x = q[0] - d.x, y = q[1] - d.y; return [x * d.c + y * d.s, -x * d.s + y * d.c]; };
/** Wohin zeigt das Fadenkreuz? setzt xr.ziel: {q:[x,y] im Plan, hoehe, k: Wand, weit} */
function zielen(o, r, hit) {
  const M = xr.modus; xr.ziel = null; let warn = "";
  if (hit && hit.oben > .9 && r[1] < -.2) { const h = hit.y;
    if (["boden", "ecken", "schwenk", "anker", "runde", "decke1"].includes(M) && xr.boden !== null && h < xr.boden - .1 && o[1] - h < 2.2) { xr.tiefer.push(h); if (xr.tiefer.length >= (xr.p.length ? 40 : 12)) { // vorher war es ein Bett, Tisch oder Podest
      xr.boden = [...xr.tiefer].sort((a, b) => a - b)[xr.tiefer.length >> 1]; if (M === "schwenk") xr.erkannt = null; xr.treffer = []; xr.tiefer = []; xr.spur = []; if (xr.p.length || xr.verdeckt?.length) { xr.p = []; xr.verdeckt = null; leiste(); melde("Der Boden liegt tiefer als zuerst erkannt. Bitte die Ecken dieses Raums neu setzen."); } } } else if (xr.boden !== null && Math.abs(h - xr.boden) < .06) xr.tiefer = []; if (xr.boden === null ? o[1] - h > .7 : Math.abs(h - xr.boden) < .06) { xr.treffer.push(h); if (xr.treffer.length > 40) xr.treffer.shift(); if (xr.treffer.length >= 12) { const b = [...xr.treffer].sort((a, b) => a - b)[xr.treffer.length >> 1]; xr.boden === null ? (xr.boden = b) : bodenNeu(b); } } }
  if (M === "boden" && xr.boden !== null) return neuerRaum();
  if (xr.boden === null) return hinweis("");
  if (M === "decke2") { // senkrecht über dem Fußpunkt: dort trifft der Zielstrahl die Kante zur Decke
    const O = drehen([o[0], -o[2]]), e = drehen([o[0] + r[0], -(o[2] + r[2])]), R = [e[0] - O[0], e[1] - O[1]], w = [xr.fuss[0] - O[0], xr.fuss[1] - O[1]], L = R[0] ** 2 + R[1] ** 2, t = (w[0] * R[0] + w[1] * R[1]) / L, quer = Math.abs(R[0] * w[1] - R[1] * w[0]) / Math.sqrt(L), hoehe = o[1] + r[1] * t - xr.boden;
    if (t > 0 && hoehe > 1.6 && hoehe < 6) quer < .08 ? (xr.ziel = { q: xr.fuss.slice(0, 2), hoehe, weit: t }) : (warn = "Ziel genau auf die senkrechte Linie.");
  } else if (xr.oben && ["ecken", "runde", "anker", "korr"].includes(M)) {
    if (r[1] > .05) { const t = (xr.boden + xr.decke - o[1]) / r[1]; if (t > 0 && t < 12) { xr.ziel = { q: drehen([o[0] + r[0] * t, -(o[2] + r[2] * t)]), weit: t }; if (t > 3.5) warn = "Geh näher ran, dann wird es genauer."; } }
  } else if (["ecken", "runde", "anker", "decke1", "moebel", "korr"].includes(M)) {
    if (r[1] < -.05) { const t = (xr.boden - o[1]) / r[1]; if (t > 0 && t < 12) { xr.ziel = { q: drehen([o[0] + r[0] * t, -(o[2] + r[2] * t)]), weit: t, o: drehen([o[0], -o[2]]), ho: o[1] - xr.boden }; if (t > 4.5) warn = "Geh näher ran, dann wird es genauer."; } }
  } else if (["hoehe", "oeff"].includes(M) && xr.raum) {
    const P = xr.raum.p, O = drehen([o[0], -o[2]]), e = drehen([o[0] + r[0], -(o[2] + r[2])]), R = [e[0] - O[0], e[1] - O[1]]; let best = null;
    P.forEach((a, k) => { if (xr.halb.length && xr.halb[0].k !== k) return; const b = P[(k + 1) % P.length], d = [b[0] - a[0], b[1] - a[1]], x = R[0] * d[1] - R[1] * d[0]; if (Math.abs(x) < 1e-6) return; const w = [a[0] - O[0], a[1] - O[1]], t = (w[0] * d[1] - w[1] * d[0]) / x, u = (w[0] * R[1] - w[1] * R[0]) / x; if (t > .1 && t < 12 && u > -.03 && u < 1.03 && (!best || t < best.weit)) best = { q: [O[0] + R[0] * t, O[1] + R[1] * t], k, hoehe: o[1] + r[1] * t - xr.boden, weit: t }; });
    if (best && M === "hoehe" && (best.hoehe < 1.6 || best.hoehe > 6)) best = null;
    if (best && M === "oeff" && best.hoehe < -.4) best = null; xr.ziel = best;
  }
  if (xr.ziel) { xr.spur.push({ t: performance.now(), M, oben: xr.oben, ...xr.ziel }); if (xr.spur.length > 40) xr.spur.shift(); }
  hinweis(warn);
}
/** Mittelwert der letzten Viertelsekunde statt eines Einzelbilds: gleicht Zittern beim Tippen aus. Bewegt sich das Handy noch, gilt der Punkt nicht. */
function ruhig(z) {
  const S = xr.spur.filter((s) => performance.now() - s.t < 260 && s.M === xr.modus && s.oben === xr.oben && s.k === z.k); if (S.length < 3) return z;
  const mitte = (f) => { const L = S.map(f).sort((a, b) => a - b); return L[L.length >> 1]; }, q = [mitte((s) => s.q[0]), mitte((s) => s.q[1])], hoehe = z.hoehe === undefined ? undefined : mitte((s) => s.hoehe);
  return S.some((s) => Math.hypot(s.q[0] - q[0], s.q[1] - q[1]) > .08 || Math.abs((s.hoehe ?? 0) - (hoehe ?? 0)) > .08) ? null : { ...z, q, hoehe };
}
const melde = (t) => { if (xr) xr.meldung = { t, bis: Date.now() + 3500 }; hinweis(""); };
function hinweis(t) { if (xr?.meldung?.bis > Date.now()) t = xr.meldung.t; if ($("ar-hinweis").textContent !== t) $("ar-hinweis").textContent = t; if (["schwenk", "fotos"].includes(xr?.modus)) return; const zu = !xr?.ziel && !["boden", "name", "fertig"].includes(xr?.modus) || xr?.modus === "moebelart"; if ($("ar-haupt").disabled !== zu) $("ar-haupt").disabled = zu; schluss(); }
const nahErste = () => xr?.modus === "ecken" && !xr.verdeckt && xr.p.length > 2 && xr.ziel && Math.hypot(xr.ziel.q[0] - xr.p[0][0], xr.ziel.q[1] - xr.p[0][1]) < .3;
function schluss() { if (xr?.modus === "ecken") { const t = xr.verdeckt ? `Punkt ${xr.verdeckt.length + 1} von 4 setzen` : nahErste() ? "Raum schließen" : "Ecke setzen"; if ($("ar-haupt").textContent !== t) $("ar-haupt").textContent = t; } }
const knopf = (t, f, an) => h("button", { type: "button", onclick: f, "aria-pressed": an === undefined ? null : String(an) }, t);
function leiste() {
  const M = xr.modus, n = scan.raeume.length + (xr.raum ? 0 : 1), mb = xr.moebel, titel = { fotos: "Schwenk einmal rundum, leicht nach unten", schwenk: "Schwenk langsam rundum, dort wo Wand und Decke sich treffen", korr: `Ecke berichtigen: Ziel auf die richtige Stelle ${xr.oben ? "oben an der Decke" : "am Boden"}`, decke1: "Ziel auf eine freie Stelle, wo Wand und Boden sich treffen", decke2: "Jetzt senkrecht nach oben: Kante zwischen Wand und Decke", moebelart: "Welches Möbel?", moebel: `${mb?.art}: ${["erste vordere Ecke am Boden", "zweite vordere Ecke am Boden", "wie tief ist es? Ziel auf eine hintere Ecke"][mb?.p.length]}`, boden: "Schwenk langsam über den Boden", ecken: xr.verdeckt ? (xr.verdeckt.length < 2 ? "Zwei Punkte am Fuß der ersten Wand" : "Zwei Punkte am Fuß der zweiten Wand") : `Raum ${n}: ${xr.p.length ? "nächste" : "erste"} ${xr.oben ? "Ecke oben an der Decke" : "Bodenecke"}`, hoehe: "Ziel auf die Kante zwischen Wand und Decke", name: "Welcher Raum ist das?", oeff: xr.raum?.fotos && !xr.selbst ? `${xr.raum.fotos.length} Fotos gemacht. Türen, Fenster und Möbel erkennt der PC` : `${xr.art === "tuer" ? "Tür" : "Fenster"}: ${xr.halb.length ? "gegenüberliegende Ecke" : xr.art === "tuer" ? "untere Ecke im Rahmen" : "erste Ecke im Rahmen"}`, runde: "Geh zurück zur allerersten Ecke und setz sie noch einmal", anker: xr.anker.length ? "Jetzt die zweite Ecke von " + scan.raeume[0].name : "Einpassen: Ziel auf die erste Ecke von " + scan.raeume[0]?.name }[M];
  $("ar-titel").textContent = titel;
  $("ar-haupt").textContent = { boden: "Boden wird gesucht …", hoehe: "Deckenhöhe setzen", name: "Ohne Namen weiter", oeff: xr.halb.length ? "Zweite Ecke setzen" : "Erste Ecke setzen", runde: "Erste Ecke setzen", anker: "Ecke setzen", decke1: "Punkt setzen", decke2: "Deckenhöhe setzen", moebelart: "Möbel wählen", moebel: mb?.p.length > 1 ? "Tiefe setzen" : "Ecke setzen" }[M] ?? "Ecke setzen"; $("ar-haupt").disabled = M !== "name"; $("ar-haupt").hidden = M === "moebelart" || (M === "oeff" && !!xr.raum?.fotos && !xr.selbst);
  $("ar-wahl").replaceChildren(...(M === "name" ? NAMEN.map((x) => knopf(x, () => benennen(x))) : []));
  const R = []; if (M === "fotos") R.push(knopf("Zurück", () => { for (const f of xr.fotos) loescheFoto(f.id).catch(() => {}); xr.fotos = []; xr.modus = "oeff"; leiste(); })); if (M === "ecken") { R.push(knopf("Zurück", zurueck), knopf("Ecke verdeckt", () => { xr.verdeckt = xr.verdeckt ? null : []; leiste(); }, !!xr.verdeckt)); if (xr.p.length > 2) R.push(knopf("Schließen", schliessen)); if (scan.raeume.length && !xr.p.length) R.push(knopf("Fertig", fertig)); }
  if (M === "hoehe") R.push(knopf("Überspringen", () => { xr.modus = "name"; leiste(); }));
  const still = M === "oeff" && xr.raum?.fotos && !xr.selbst; if (still) R.push(knopf("Selbst antippen", () => { xr.selbst = true; leiste(); }), knopf("Ecke berichtigen", berichtigen));
  if (M === "schwenk") R.push(...(xr.knips && !xr.gehen && schwenkFertig() && xr.platz < MEHR ? [knopf("Noch ein Standpunkt", weiterGehen)] : []), knopf("Neu beginnen", neuerRaum), knopf("Von Hand", () => { notiz("von Hand gewählt"); xr.hand = true; neuerRaum(); }), ...(scan.raeume.length ? [knopf("Fertig", fertig)] : [])); if (M === "korr") R.push(knopf("Zurück", () => { xr.oben = false; xr.modus = "oeff"; leiste(); }), knopf("Oben zielen", () => { xr.oben = !xr.oben; leiste(); }, xr.oben));
  if (M === "ecken" && !xr.p.length && xr.tiefe) R.push(knopf("Automatisch", () => { xr.hand = false; neuerRaum(); }));
  if (M === "oeff" && !still) R.push(knopf("Tür", () => { xr.art = "tuer"; xr.halb = []; leiste(); }, xr.art === "tuer"), knopf("Fenster", () => { xr.art = "fenster"; xr.halb = []; leiste(); }, xr.art === "fenster"), knopf("Zurück", zurueck));
  if (M === "runde") R.push(knopf("Überspringen", () => xr.s.end()));
  if (["boden", "anker"].includes(M)) R.push(knopf("Abbrechen", () => xr.s.end()));
  $("ar-reihe").replaceChildren(...R);
  if (M === "oeff") $("ar-wahl").replaceChildren(...(still ? [] : [knopf("Möbel aufnehmen", () => { xr.halb = []; xr.modus = "moebelart"; leiste(); }), ...(xr.knips && !xr.raum.fotos ? [knopf("Fotos für die KI", () => { Object.assign(xr, { halb: [], fotos: [], sicht: new Set(), scharf: new Map(), plaetze: [], platzAnker: null, gehen: false }); xr.modus = "fotos"; leiste(); })] : []), knopf("Ecke berichtigen", berichtigen)]), knopf("Nächster Raum", () => { xr.selbst = false; neuerRaum(); }), knopf("Alle Räume fertig", fertig));
  const h0 = ["runde", "anker"].includes(M) && scan.raeume[0]?.hs; if (M === "ecken" || h0) $("ar-wahl").replaceChildren(knopf("Möbel davor: oben messen", () => { if (h0) xr.decke = h0; xr.oben = !xr.oben; if (xr.oben && !xr.decke) { xr.oben = false; xr.modus = "decke1"; } leiste(); }, xr.oben));
  if (M === "decke1" || M === "decke2") $("ar-reihe").replaceChildren(knopf("Zurück", () => { xr.modus = M === "decke2" ? "decke1" : "ecken"; leiste(); }));
  if (M === "moebelart") { $("ar-wahl").replaceChildren(...Object.keys(MOEBEL).map((x) => knopf(x, () => { xr.moebel = { art: x, p: [] }; xr.modus = "moebel"; leiste(); }))); const l = xr.raum.moebel?.at(-1); $("ar-reihe").replaceChildren(...(l ? [knopf(`${l.art} löschen`, () => { xr.raum.moebel.pop(); sichern(); leiste(); })] : []), knopf("Fertig mit Möbeln", () => { xr.modus = "oeff"; leiste(); })); }
  if (M === "moebel") $("ar-reihe").replaceChildren(knopf("Zurück", () => { mb.p.length ? mb.p.pop() : (xr.modus = "moebelart"); leiste(); }), ...(mb.p.length > 1 ? [knopf("Steht an der Wand", () => stelle(null))] : []));
}
function stelle(c) { // Möbel ablegen; ohne dritten Punkt reicht es bis zur Wand dahinter
  const [a, b] = xr.moebel.p, l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (!c && Math.min(bisWand(xr.raum.p, m, n), bisWand(xr.raum.p, m, [-n[0], -n[1]])) > 2.6) return melde("Die nächste Wand ist zu weit weg. Bitte eine hintere Ecke antippen.");
  if (c && Math.abs((c[0] - m[0]) * n[0] + (c[1] - m[1]) * n[1]) < .1) return melde("Der Punkt liegt noch auf der Vorderkante. Bitte weiter hinten zielen.");
  (xr.raum.moebel ??= []).push({ art: xr.moebel.art, a, b, ...(c && { c }) }); xr.moebel = null; xr.modus = "moebelart"; sichern(); leiste();
}
function berichtigen() { xr.halb = []; xr.modus = "korr"; leiste(); }
function fertig() { xr.raum = null; xr.oben = false; if (scan.raeume.length > 1 && !xr.drehung && !(xr.halte.length && scan.raeume.every((r) => r.auto))) { xr.modus = "runde"; leiste(); } else xr.s.end(); }
function zurueck() { if (xr.modus === "ecken") xr.verdeckt?.length ? xr.verdeckt.pop() : xr.verdeckt ? (xr.verdeckt = null) : loslassen(xr.p.pop()); else if (xr.halb.length) xr.halb = []; else xr.raum.oeff.pop(); sichern(); leiste(); }
function schliessen() {
  const kurz = xr.p.some((_, i) => laenge(xr.p, i) < .08), F = Math.abs(inhalt(xr.p)); if (kurz || F < .5) return melde("Zwei Ecken liegen aufeinander. Mit „Zurück“ die letzte Ecke löschen.");
  xr.raum = ordne({ name: "Raum " + (scan.raeume.length + 1), h: 2.5, p: xr.p.map((q) => q.map((v) => +v.toFixed(4))), mess: {}, oeff: [] }); if (xr.decke) xr.raum.h = xr.raum.hs = +xr.decke.toFixed(3); scan.raeume.push(xr.raum); xr.p.forEach(loslassen); raumAnkern(xr.raum); xr.p = []; xr.oben = false; xr.modus = xr.decke ? "name" : "hoehe"; sichern(); leiste();
}
function benennen(n) { const g = scan.raeume.filter((r) => r.name === n || r.name.startsWith(n + " ")).length; xr.raum.name = g ? `${n} ${g + 1}` : n; xr.modus = "oeff"; xr.art = "tuer"; sichern(); leiste(); }
$("ar-haupt").onclick = () => {
  if (!xr) return; const M = xr.modus; if (M === "schwenk") return uebernehmen(); if (M === "fotos") { if (xr.fotos.length) xr.raum.fotos = fotoLage(); xr.fotos = []; xr.modus = "oeff"; sichern(); return leiste(); } if (M === "name") { xr.modus = "oeff"; return leiste(); } if (!xr.ziel) return;
  const z = ruhig(xr.ziel); if (!z) return melde("Halte das Handy kurz ruhig und tippe dann.");
  navigator.vibrate?.(25); const q = [...z.q, scan.weg];
  if (M === "decke1") { xr.fuss = q; xr.modus = "decke2"; leiste(); }
  else if (M === "decke2") { xr.decke = z.hoehe; xr.oben = true; xr.modus = "ecken"; leiste(); }
  else if (M === "moebel") { const P = xr.moebel.p; if (P.length === 1 && Math.hypot(q[0] - P[0][0], q[1] - P[0][1]) < .2) return melde("Die Ecken liegen zu nah beieinander."); if (P.length > 1) return stelle(q); P.push(q); leiste(); }
  else if (M === "ecken") {
    if (nahErste()) return schliessen();
    if (xr.verdeckt) { xr.verdeckt.push(q); if (xr.verdeckt.length === 4) { const [a, b, c, d] = xr.verdeckt, u = [b[0] - a[0], b[1] - a[1]], v = [d[0] - c[0], d[1] - c[1]], x = u[0] * v[1] - u[1] * v[0]; xr.verdeckt = null; if (Math.abs(x) < .15 * Math.hypot(...u) * Math.hypot(...v)) { leiste(); return melde("Die Punkte liegen auf derselben Wand. Bitte zwei verschiedene Wände."); } const t = ((c[0] - a[0]) * v[1] - (c[1] - a[1]) * v[0]) / x; xr.p.push([a[0] + u[0] * t, a[1] + u[1] * t, scan.weg]); } return leiste(); }
    if (!xr.oben) { q.o = z.o; q.ho = z.ho; } xr.p.push(q); anker(q, xr.oben ? xr.decke : 0, q); leiste();
  } else if (M === "korr") {
    const P = xr.raum.p, i = P.reduce((b, a, j) => (Math.hypot(a[0] - q[0], a[1] - q[1]) < Math.hypot(P[b][0] - q[0], P[b][1] - q[1]) ? j : b), 0); if (Math.hypot(P[i][0] - q[0], P[i][1] - q[1]) > .8) return melde("Hier ist keine Ecke in der Nähe.");
    P[i][0] = +q[0].toFixed(4); P[i][1] = +q[1].toFixed(4); xr.oben = false; xr.modus = "oeff"; sichern(); leiste(); melde("Ecke berichtigt.");
  } else if (M === "hoehe") { xr.raum.h = xr.raum.hs = +z.hoehe.toFixed(3); xr.modus = "name"; sichern(); leiste(); }
  else if (M === "oeff") {
    xr.halb.push({ ...z, q }); if (xr.halb.length < 2) return leiste();
    const [a, b] = xr.halb, unten = Math.max(0, Math.min(a.hoehe, b.hoehe)), oben = Math.max(a.hoehe, b.hoehe); xr.halb = [];
    if (Math.hypot(a.q[0] - b.q[0], a.q[1] - b.q[1]) < .3) { leiste(); return melde("Die Öffnung ist schmaler als 30 cm. Bitte noch einmal."); }
    xr.raum.oeff.push({ art: xr.art, k: a.k, a: a.q, b: b.q, ...(xr.art === "fenster" ? oben - unten > .25 && { bruestung: +unten.toFixed(2), hoch: +(oben - unten).toFixed(2) } : oben > 1.7 && oben < 3.5 && { hoch: +oben.toFixed(2) }) }); if (xr.art === "tuer" && oben > 2.3) melde(`Diese Tür wäre ${m2(oben)} m hoch. Wenn das nicht stimmt: „Zurück“ und noch einmal messen.`); if (xr.art === "tuer" && oben <= 1.7) melde("Die Türhöhe fehlt. Tippe erst unten, dann schräg gegenüber oben in den Rahmen."); sichern(); leiste();
  } else if (M === "runde") { const e = ersteEcke(), dx = q[0] - e[0], dy = q[1] - e[1]; if (Math.hypot(dx, dy) > 1) return melde("Das ist mehr als 1 Meter neben der ersten Ecke. Ist es die richtige?"); scan.runde = { weg: scan.weg, dx, dy }; xr.s.end(); }
  else if (M === "anker") { xr.anker.push(q); if (xr.anker.length === 2) { const [a, b] = scan.raeume[0].p, [c, d] = xr.anker, w = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(d[1] - c[1], d[0] - c[0]); if (Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - Math.hypot(d[0] - c[0], d[1] - c[1])) > .25) { xr.anker = []; leiste(); return melde("Der Abstand passt nicht zum Scan. Bitte beide Ecken noch einmal."); } const co = Math.cos(w), si = Math.sin(w), mx = (c[0] + d[0]) / 2, my = (c[1] + d[1]) / 2; xr.drehung = { c: co, s: si, x: (a[0] + b[0]) / 2 - (mx * co - my * si), y: (a[1] + b[1]) / 2 - (mx * si + my * co) }; return neuerRaum(); } leiste(); }
};
const ersteEcke = () => scan.raeume[0].start ?? scan.raeume[0].p.reduce((x, y) => ((y[2] ?? 0) < (x[2] ?? 0) ? y : x));
function malen(v) { // Linien und Maße über das Kamerabild legen
  const c = $("bild"), d = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight; if (c.width !== Math.round(W * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
  const g = c.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = "round";
  const sicht = v.transform.inverse.matrix, pr = v.projectionMatrix, kam = (q, hh = 0) => { const w = zurueckdrehen(q); return mal(sicht, [w[0], (xr.boden ?? 0) + hh, -w[1]]); }, schirm = (k) => { const s = mal(pr, k); return [((s[0] / s[3] + 1) / 2) * W, ((1 - s[1] / s[3]) / 2) * H]; };
  const linie = (a, b, f, br = 4, str = []) => { if (a[2] > -.05 && b[2] > -.05) return null; const kl = (p, q) => { if (p[2] <= -.05) return p; const t = (-.05 - p[2]) / (q[2] - p[2]); return p.map((x, i) => x + (q[i] - x) * t); }, A = schirm(kl(a, b)), B = schirm(kl(b, a)); g.strokeStyle = f; g.lineWidth = br; g.setLineDash(str); g.beginPath(); g.moveTo(...A); g.lineTo(...B); g.stroke(); return [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; };
  const schild = (p, t) => { if (!p) return; g.font = "600 16px system-ui, sans-serif"; const b = g.measureText(t).width + 16; g.fillStyle = "#fff"; g.beginPath(); g.roundRect(p[0] - b / 2, p[1] - 15, b, 30, 8); g.fill(); g.fillStyle = "#18211e"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, p[0], p[1] + 1); };
  const punkt = (q, hh) => { const k = kam(q, hh); if (k[2] > -.05) return; const s = schirm(k); g.setLineDash([]); g.fillStyle = "#fff"; g.strokeStyle = "#1f6f5c"; g.lineWidth = 4; g.beginPath(); g.arc(...s, 8, 0, 7); g.fill(); g.stroke(); };
  for (const r of scan.raeume) { const hell = r === xr.raum; r.p.forEach((a, i) => linie(kam(a), kam(r.p[(i + 1) % r.p.length]), hell ? "#57e0b4" : "#57e0b470", hell ? 4 : 2)); for (const o of r.oeff) { const u = o.bruestung ?? 0, ob = u + (o.hoch ?? 2), E = [[o.a, u], [o.b, u], [o.b, ob], [o.a, ob]]; if (hell) E.forEach((e, i) => linie(kam(...e), kam(...E[(i + 1) % 4]), o.art === "tuer" ? "#ffd166" : "#7cc7ff", 3)); } }
  const hh = xr.oben ? xr.decke : 0; if (xr.modus === "decke2") linie(kam(xr.fuss), kam(xr.fuss, 4), "#ffd166", 4);
  for (const m of xr.raum?.moebel ?? []) { linie(kam(m.a), kam(m.b), "#ffffff"); if (m.c) linie(kam(m.b), kam(m.c), "#ffffff"); }
  if (xr.moebel) { const P = xr.moebel.p; P.forEach((q) => punkt(q)); if (P[1]) linie(kam(P[0]), kam(P[1]), "#ffffff"); if (xr.ziel && P.length === 1) schild(linie(kam(P[0]), kam(xr.ziel.q), "#ffffff", 3, [8, 8]), m2(Math.hypot(P[0][0] - xr.ziel.q[0], P[0][1] - xr.ziel.q[1])) + " m"); }
  if (xr.erkannt) { const E = xr.erkannt, P = E.p.map((q) => drehen(q)); P.forEach((a, i) => { const b = P[(i + 1) % P.length], f = E.sicher[i] ? "#57e0b4" : "#ffd166"; linie(kam(a), kam(b), f, 3); schild(linie(kam(a, E.decke), kam(b, E.decke), f, 5), m2(Math.hypot(a[0] - b[0], a[1] - b[1])) + " m"); linie(kam(a), kam(a, E.decke), "#ffffffa0", 2); }); }
  if (["schwenk", "fotos"].includes(xr.modus) && xr.knips && xr.vor && !xr.gehen) { // Ring: oben ist die Blickrichtung, helle Stücke sind schon fotografiert
    const x = W - 50, y = H * .3, blick = Math.atan2(xr.vor.r[2], xr.vor.r[0]), art = xr.modus === "fotos" || (xr.platz < 2 && rundeOben()) ? "u" : "o"; g.setLineDash([]); g.lineCap = "butt"; g.fillStyle = "#101614c0"; g.beginPath(); g.arc(x, y, 38, 0, 7); g.fill(); g.lineWidth = 8;
    for (let i = 0; i < 12; i++) { const w = (i > 5 ? i - 12 : i) * Math.PI / 6 - blick - Math.PI / 2; g.strokeStyle = xr.sicht.has(art + i) ? "#57e0b4" : "#ffffff50"; g.beginPath(); g.arc(x, y, 27, w + .04, w + Math.PI / 6 - .04); g.stroke(); } g.fillStyle = "#fff"; g.beginPath(); g.moveTo(x, y - 15); g.lineTo(x + 7, y + 4); g.lineTo(x - 7, y + 4); g.fill(); g.lineCap = "round"; }
  if (xr.modus === "korr") xr.raum.p.forEach((q) => punkt(q, xr.oben ? xr.raum.h : 0)); if (xr.modus === "runde") punkt(ersteEcke());
  xr.p.forEach((a, i) => { if (i) schild(linie(kam(xr.p[i - 1], hh), kam(a, hh), "#57e0b4"), m2(Math.hypot(a[0] - xr.p[i - 1][0], a[1] - xr.p[i - 1][1])) + " m"); });
  const z = xr.ziel; if (z && xr.modus === "ecken" && xr.p.length && !xr.verdeckt) schild(linie(kam(xr.p.at(-1), hh), kam(z.q, hh), "#ffffff", 3, [8, 8]), m2(Math.hypot(z.q[0] - xr.p.at(-1)[0], z.q[1] - xr.p.at(-1)[1])) + " m");
  for (const q of [...xr.p, ...(xr.verdeckt ?? []), ...xr.anker]) punkt(q, hh); if (z && xr.halb.length) { const a = xr.halb[0]; punkt(a.q, a.hoehe); const E = [[a.q, a.hoehe], [z.q, a.hoehe], [z.q, z.hoehe], [a.q, z.hoehe]]; E.forEach((e, i) => linie(kam(...e), kam(...E[(i + 1) % 4]), "#ffffff", 3, [8, 8])); schild([W / 2, H / 2 + 44], m2(Math.hypot(a.q[0] - z.q[0], a.q[1] - z.q[1])) + " m"); }
  if (z && ["hoehe", "decke2"].includes(xr.modus)) schild([W / 2, H / 2 + 44], m2(z.hoehe) + " m");
  g.setLineDash([]); g.strokeStyle = z ? "#fff" : "#ffffff80"; g.lineWidth = 3; g.beginPath(); g.arc(W / 2, H / 2, nahErste() ? 22 : 15, 0, 7); g.stroke(); g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(W / 2, H / 2, 3, 0, 7); g.fill();
}
const code = einladung(); code ? verbinden(code) : start();
addEventListener("hashchange", () => { const c = einladung(); if (c && !xr) verbinden(c); });
