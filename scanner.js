// Raumscanner fürs Handy: Ecken, Türen und Fenster mit AR antippen, nachmessen, an den PC schicken. Es wird nichts ins Internet übertragen.
import { planAus, ordne, laenge, inhalt } from "./scan.js";
import { zeichne, lesen } from "./plan.js";
const $ = (id) => document.getElementById(id), SPEICHER = "raumscan", NAMEN = ["Wohnen", "Küche", "Bad", "WC", "Flur", "Schlafen", "Kind", "Büro", "HWR", "Abstell"];
const h = (n, w = {}, ...k) => { const e = document.createElement(n); for (const [a, v] of Object.entries(w)) a.startsWith("on") ? (e[a] = v) : v === true ? e.setAttribute(a, "") : v !== false && v != null && e.setAttribute(a, v); e.append(...k.flat().filter((x) => x != null && x !== false)); return e; };
const leer = () => ({ art: "raumscan", v: 1, titel: "", aussen: .365, waende: {}, raeume: [], runde: null, weg: 0, zeit: new Date().toISOString() });
let scan; try { scan = JSON.parse(localStorage[SPEICHER]); } catch { scan = null; } if (scan?.art !== "raumscan") scan = leer();
const sichern = () => { try { localStorage[SPEICHER] = JSON.stringify(scan); } catch {} }, m2 = (v) => v.toFixed(2).replace(".", ",");
const zahl = (t) => { const v = parseFloat(String(t).replace(",", ".")); return v > 0 ? (v >= 20 ? v / 100 : v) : null; }; // 414,5 gilt als cm

// ---------------------------------------------------------------- Seiten
const seite = (...k) => $("seite").replaceChildren(...k.flat().filter((x) => x instanceof Node));
async function start() {
  const geht = await navigator.xr?.isSessionSupported?.("immersive-ar").catch(() => false), n = scan.raeume.length;
  seite(h("h1", {}, "Raumscanner"),
    h("p", {}, "Geh durch alle Räume, tippe Ecken, Türen und Fenster an und miss ein paar Längen nach. Der Grundriss geht dann an den Revit-Assistenten."),
    !geht && h("div", { class: "hinweis" }, "Dieses Gerät oder dieser Browser kann nicht scannen. Öffne die Seite in Chrome auf dem Pixel. Fehlt „Google Play-Dienste für AR“, installiere sie im Play Store."),
    h("div", { class: "stapel" }, n > 0 && h("button", { class: "haupt", onclick: pruefen }, n === 1 ? "Scan mit 1 Raum öffnen" : `Scan mit ${n} Räumen öffnen`),
      h("button", { class: n ? "" : "haupt", disabled: !geht, onclick: () => { if (n && !confirm("Der gespeicherte Scan wird gelöscht. Neu anfangen?")) return; scan = leer(); kamera(); } }, "Neuen Scan starten"),
      !n && h("button", { onclick: beispiel }, "Beispiel ansehen")),
    h("section", { class: "stapel" }, h("h2", {}, "So wird es genau"), h("ol", {}, ["Licht an, Türen auf. Halte das Handy ruhig und geh langsam.", "Stell dich höchstens 3 Meter vor die Ecke und ziel dorthin, wo Wand und Boden sich treffen.", "Scanne alle Räume in einem Durchgang.", "Miss danach je Raum Breite und Länge und je Wandstärke einmal am Türrahmen nach."].map((t) => h("li", {}, t)))),
    h("p", { class: "leise" }, "Kamera und Scan bleiben auf deinem Handy. Erst „An den PC schicken“ gibt die Datei an die App weiter, die du auswählst."));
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
    ...scan.raeume.map((r, ri) => { const bild = kleinplan(ergebnis?.raeume[ri] ?? r), n = r.p.length, seiten = n === 4 ? [0, 1] : r.p.map((_, i) => i), m = h("div", { class: "mass" });
      for (const i of seiten) { const l = laenge(r.p, i), [a, f, w, feld] = eingabe(`Seite ${i + 1}`, `Scan ${m2(l)} m`, r.mess?.[i], (v) => { r.mess ??= {}; v ? (r.mess[i] = v) : delete r.mess[i]; }, l); feld.onfocus = () => bild.seiten[i].classList.add("an"); feld.onblur = () => bild.seiten[i].classList.remove("an"); m.append(a, f, w); }
      const [a, f, w] = eingabe("Raumhöhe", r.hs ? `Scan ${m2(r.hs)} m` : "nicht gescannt", r.hm, (v) => { r.hm = v; r.h = v ?? r.hs ?? 2.5; }, r.hs); m.append(a, f, w);
      const name = h("input", { value: r.name, "aria-label": "Raumname", list: "namen", onchange: (e) => { r.name = e.target.value.trim() || "Raum"; sichern(); vorschau(); } });
      return h("section", { class: "raum" }, h("header", {}, name, h("button", { onclick: () => { if (!confirm(`${r.name} löschen?`)) return; scan.raeume.splice(ri, 1); scan.waende = Object.fromEntries(Object.entries(scan.waende).flatMap(([k, v]) => { const [x, y] = k.split("-").map(Number); return x === ri || y === ri ? [] : [[`${x - (x > ri)}-${y - (y > ri)}`, v]]; })); sichern(); pruefen(); } }, "Löschen")), h("div", { class: "innen" }, bild, m)); }),
    h("section", { class: "raum" }, h("h2", {}, "Wandstärken"), h("p", {}, "In Zentimetern, am Tür- oder Fensterrahmen, mit Putz."), h("div", { class: "mass" }, ...eingabe("Außenwand", "sonst 36,5 cm", scan.aussen === .365 && !scan.aussenM ? null : scan.aussen, (v) => { scan.aussenM = !!v; scan.aussen = v ?? .365; }, null, true).slice(0, 3),
      ...(ergebnis?.zwischen ?? []).flatMap((z) => eingabe(`${z.von} / ${z.bis}`, `geschätzt ${String(Math.round(z.d * 200) / 2).replace(".", ",")} cm`, scan.waende[z.k], (v) => { v ? (scan.waende[z.k] = v) : delete scan.waende[z.k]; }, null, true).slice(0, 3)))),
    h("label", { class: "stapel" }, h("h2", {}, "Name des Scans"), h("input", { value: scan.titel, placeholder: "z. B. Bestand EG", onchange: (e) => { scan.titel = e.target.value.trim(); sichern(); } })),
    h("datalist", { id: "namen" }, NAMEN.map((n) => h("option", { value: n }))),
    h("div", { class: "stapel" }, h("button", { class: "haupt", onclick: schicken }, "An den PC schicken"), h("p", { role: "status", id: "gesendet" }, "Wähle OneDrive und dort den Ordner „Revit-Skizzen“. Der Revit-Assistent zeigt den Scan dann auf der Startseite."), geht && h("button", { onclick: () => kamera(true) }, "Weitere Räume scannen"), h("button", { onclick: start }, "Zur Startseite")));
  scrollTo(0, 0);
}
async function schicken() {
  sichern(); const name = `Raumscan_${(scan.titel || "Bestand").replace(/[^\wäöüÄÖÜß-]+/g, "-")}_${new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "")}.txt`, datei = new File([JSON.stringify(scan)], name, { type: "text/plain" });
  try { if (navigator.canShare?.({ files: [datei] })) { await navigator.share({ files: [datei], title: name }); $("gesendet").textContent = "Weitergegeben. Am PC den Revit-Assistenten öffnen."; return; } } catch (e) { if (e.name === "AbortError") return; }
  const a = h("a", { href: URL.createObjectURL(datei), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); $("gesendet").textContent = `Als ${name} in „Downloads“ gespeichert. Leg die Datei in OneDrive in den Ordner „Revit-Skizzen“.`;
}
function beispiel() {
  const w = (k, a, b) => ({ art: "fenster", k, a, b, bruestung: .9, hoch: 1.26 }), t = (k, a, b) => ({ art: "tuer", k, a, b });
  scan = { ...leer(), titel: "Beispiel", raeume: [{ name: "Wohnen", h: 2.52, hs: 2.52, p: [[0, 0], [4.09, .03], [4.06, 6.21], [-.02, 6.2]], mess: {}, oeff: [w(3, [0, 4], [0, 2]), t(1, [4.1, .7], [4.1, 1.6])] }, { name: "Flur", h: 2.5, hs: 2.5, p: [[4.24, .02], [7.2, 0], [7.22, 2.1], [4.25, 2.12]], mess: {}, oeff: [t(0, [5, 0], [6, 0])] }, { name: "Bad", h: 2.51, hs: 2.51, p: [[4.26, 2.25], [7.2, 2.24], [7.21, 6.2], [4.24, 6.22]], mess: {}, oeff: [w(2, [6.4, 6.2], [5.4, 6.2]), t(0, [5, 2.2], [5.9, 2.2])] }] }; pruefen();
}

// ---------------------------------------------------------------- Kamera
// Weltkoordinaten: x, y oben, z. Plan: x, -z. Sobald der Boden bekannt ist, zählt der Schnitt des Zielstrahls mit Boden oder Wand, das ist ruhiger als einzelne AR-Treffer.
let xr = null;
const mal = (m, v) => [0, 1, 2, 3].map((i) => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i] * (v[3] ?? 1));
async function kamera(weiter = false) {
  let s; try { s = await navigator.xr.requestSession("immersive-ar", { requiredFeatures: ["hit-test", "local", "dom-overlay"], domOverlay: { root: $("ar") } }); }
  catch (e) { return alert(e.name === "NotAllowedError" ? "Bitte erlaube die Kamera für diese Seite und tippe noch einmal." : "Der Scan startet nicht. Prüfe im Play Store, ob „Google Play-Dienste für AR“ aktuell ist."); }
  const gl = document.createElement("canvas").getContext("webgl", { xrCompatible: true, alpha: true }); await gl.makeXRCompatible?.();
  s.updateRenderState({ baseLayer: new XRWebGLLayer(s, gl) });
  const raum = await s.requestReferenceSpace("local"), quelle = await s.requestHitTestSource({ space: await s.requestReferenceSpace("viewer") });
  $("ar").hidden = false; $("seite").hidden = true;
  xr = { s, boden: null, treffer: [], p: [], ziel: null, modus: weiter && scan.raeume.length ? "anker" : "boden", art: "tuer", halb: [], verdeckt: null, letzte: null, raum: null, drehung: null, anker: [], blockiert: "" };
  $("ar").onbeforexrselect = (e) => e.preventDefault();
  s.addEventListener("end", () => { $("ar").hidden = true; $("seite").hidden = false; xr = null; sichern(); scan.raeume.length ? pruefen() : start(); });
  leiste();
  const bild = (_, f) => { if (!xr) return; s.requestAnimationFrame(bild); const l = s.renderState.baseLayer; gl.bindFramebuffer(gl.FRAMEBUFFER, l.framebuffer); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const lage = f.getViewerPose(raum); if (!lage) { xr.ziel = null; return hinweis("Die Kamera hat die Orientierung verloren. Langsam über den Boden schwenken."); }
    const v = lage.views[0], t = v.transform.position, m = v.transform.matrix, o = [t.x, t.y, t.z], r = [-m[8], -m[9], -m[10]];
    if (xr.letzte) scan.weg += Math.min(Math.hypot(o[0] - xr.letzte[0], o[2] - xr.letzte[2]), .5); xr.letzte = o;
    const hit = f.getHitTestResults(quelle)[0]?.getPose(raum)?.transform; zielen(o, r, hit && { y: hit.position.y, oben: hit.matrix[5] }); malen(v); };
  s.requestAnimationFrame(bild);
}
const drehen = (q, ohne) => { const d = xr.drehung; return !d || ohne ? q : [q[0] * d.c - q[1] * d.s + d.x, q[0] * d.s + q[1] * d.c + d.y]; }, zurueckdrehen = (q) => { const d = xr.drehung; if (!d) return q; const x = q[0] - d.x, y = q[1] - d.y; return [x * d.c + y * d.s, -x * d.s + y * d.c]; };
/** Wohin zeigt das Fadenkreuz? setzt xr.ziel: {q:[x,y] im Plan, hoehe, k: Wand, weit} */
function zielen(o, r, hit) {
  const M = xr.modus; xr.ziel = null; let warn = "";
  if (hit && hit.oben > .9 && r[1] < -.2 && ["boden", "ecken", "anker", "runde"].includes(M)) { const h = hit.y; if (xr.boden === null ? o[1] - h > .7 : Math.abs(h - xr.boden) < .06) { xr.treffer.push(h); if (xr.treffer.length > 40) xr.treffer.shift(); if (xr.treffer.length >= 12) xr.boden = [...xr.treffer].sort((a, b) => a - b)[xr.treffer.length >> 1]; } }
  if (M === "boden" && xr.boden !== null) { xr.modus = "ecken"; leiste(); return; }
  if (xr.boden === null) return hinweis("");
  if (["ecken", "runde", "anker"].includes(M)) {
    if (r[1] < -.05) { const t = (xr.boden - o[1]) / r[1]; if (t > 0 && t < 12) { xr.ziel = { q: drehen([o[0] + r[0] * t, -(o[2] + r[2] * t)]), weit: t }; if (t > 4.5) warn = "Geh näher ran, dann wird es genauer."; } }
  } else if (["hoehe", "oeff"].includes(M) && xr.raum) {
    const P = xr.raum.p, O = drehen([o[0], -o[2]]), e = drehen([o[0] + r[0], -(o[2] + r[2])]), R = [e[0] - O[0], e[1] - O[1]]; let best = null;
    P.forEach((a, k) => { if (xr.halb.length && xr.halb[0].k !== k) return; const b = P[(k + 1) % P.length], d = [b[0] - a[0], b[1] - a[1]], x = R[0] * d[1] - R[1] * d[0]; if (Math.abs(x) < 1e-6) return; const w = [a[0] - O[0], a[1] - O[1]], t = (w[0] * d[1] - w[1] * d[0]) / x, u = (w[0] * R[1] - w[1] * R[0]) / x; if (t > .1 && t < 12 && u > -.03 && u < 1.03 && (!best || t < best.weit)) best = { q: [O[0] + R[0] * t, O[1] + R[1] * t], k, hoehe: o[1] + r[1] * t - xr.boden, weit: t }; });
    if (best && M === "hoehe" && (best.hoehe < 1.6 || best.hoehe > 6)) best = null;
    if (best && M === "oeff" && best.hoehe < -.4) best = null; xr.ziel = best;
  }
  hinweis(warn);
}
const melde = (t) => { if (xr) xr.meldung = { t, bis: Date.now() + 3500 }; hinweis(""); };
function hinweis(t) { if (xr?.meldung?.bis > Date.now()) t = xr.meldung.t; if ($("ar-hinweis").textContent !== t) $("ar-hinweis").textContent = t; const zu = !xr?.ziel && !["boden", "name", "fertig"].includes(xr?.modus); if ($("ar-haupt").disabled !== zu) $("ar-haupt").disabled = zu; schluss(); }
const nahErste = () => xr?.modus === "ecken" && !xr.verdeckt && xr.p.length > 2 && xr.ziel && Math.hypot(xr.ziel.q[0] - xr.p[0][0], xr.ziel.q[1] - xr.p[0][1]) < .3;
function schluss() { if (xr?.modus === "ecken") { const t = xr.verdeckt ? `Punkt ${xr.verdeckt.length + 1} von 4 setzen` : nahErste() ? "Raum schließen" : "Ecke setzen"; if ($("ar-haupt").textContent !== t) $("ar-haupt").textContent = t; } }
const knopf = (t, f, an) => h("button", { type: "button", onclick: f, "aria-pressed": an === undefined ? null : String(an) }, t);
function leiste() {
  const M = xr.modus, n = scan.raeume.length + (xr.raum ? 0 : 1), titel = { boden: "Schwenk langsam über den Boden", ecken: xr.verdeckt ? (xr.verdeckt.length < 2 ? "Zwei Punkte am Fuß der ersten Wand" : "Zwei Punkte am Fuß der zweiten Wand") : `Raum ${n}: ${xr.p.length ? "nächste Bodenecke" : "erste Bodenecke"}`, hoehe: "Ziel auf die Kante zwischen Wand und Decke", name: "Welcher Raum ist das?", oeff: `${xr.art === "tuer" ? "Tür" : "Fenster"}: ${xr.halb.length ? "gegenüberliegende Ecke" : xr.art === "tuer" ? "untere Ecke im Rahmen" : "erste Ecke im Rahmen"}`, runde: "Geh zurück zur allerersten Ecke und setz sie noch einmal", anker: xr.anker.length ? "Jetzt die zweite Ecke von " + scan.raeume[0].name : "Einpassen: Ziel auf die erste Ecke von " + scan.raeume[0]?.name }[M];
  $("ar-titel").textContent = titel;
  $("ar-haupt").textContent = { boden: "Boden wird gesucht …", hoehe: "Deckenhöhe setzen", name: "Ohne Namen weiter", oeff: xr.halb.length ? "Zweite Ecke setzen" : "Erste Ecke setzen", runde: "Erste Ecke setzen", anker: "Ecke setzen" }[M] ?? "Ecke setzen"; $("ar-haupt").disabled = M !== "name";
  $("ar-wahl").replaceChildren(...(M === "name" ? NAMEN.map((x) => knopf(x, () => benennen(x))) : []));
  const R = []; if (M === "ecken") { R.push(knopf("Zurück", zurueck), knopf("Ecke verdeckt", () => { xr.verdeckt = xr.verdeckt ? null : []; leiste(); }, !!xr.verdeckt)); if (xr.p.length > 2) R.push(knopf("Schließen", schliessen)); if (scan.raeume.length && !xr.p.length) R.push(knopf("Fertig", fertig)); }
  if (M === "hoehe") R.push(knopf("Überspringen", () => { xr.modus = "name"; leiste(); }));
  if (M === "oeff") R.push(knopf("Tür", () => { xr.art = "tuer"; xr.halb = []; leiste(); }, xr.art === "tuer"), knopf("Fenster", () => { xr.art = "fenster"; xr.halb = []; leiste(); }, xr.art === "fenster"), knopf("Zurück", zurueck));
  if (M === "runde") R.push(knopf("Überspringen", () => xr.s.end()));
  if (["boden", "anker"].includes(M)) R.push(knopf("Abbrechen", () => xr.s.end()));
  $("ar-reihe").replaceChildren(...R);
  if (M === "oeff") $("ar-wahl").replaceChildren(knopf("Nächster Raum", () => { xr.raum = null; xr.p = []; xr.halb = []; xr.treffer = []; xr.modus = "ecken"; leiste(); }), knopf("Alle Räume fertig", fertig));
}
function fertig() { xr.raum = null; if (scan.raeume.length > 1 && !xr.drehung) { xr.modus = "runde"; leiste(); } else xr.s.end(); }
function zurueck() { if (xr.modus === "ecken") xr.verdeckt?.length ? xr.verdeckt.pop() : xr.verdeckt ? (xr.verdeckt = null) : xr.p.pop(); else if (xr.halb.length) xr.halb = []; else xr.raum.oeff.pop(); sichern(); leiste(); }
function schliessen() {
  const kurz = xr.p.some((_, i) => laenge(xr.p, i) < .08), F = Math.abs(inhalt(xr.p)); if (kurz || F < .5) return melde("Zwei Ecken liegen aufeinander. Mit „Zurück“ die letzte Ecke löschen.");
  xr.raum = ordne({ name: "Raum " + (scan.raeume.length + 1), h: 2.5, p: xr.p.map((q) => q.map((v) => +v.toFixed(4))), mess: {}, oeff: [] }); scan.raeume.push(xr.raum); xr.p = []; xr.modus = "hoehe"; sichern(); leiste();
}
function benennen(n) { const g = scan.raeume.filter((r) => r.name === n || r.name.startsWith(n + " ")).length; xr.raum.name = g ? `${n} ${g + 1}` : n; xr.modus = "oeff"; xr.art = "tuer"; sichern(); leiste(); }
$("ar-haupt").onclick = () => {
  if (!xr) return; const z = xr.ziel, M = xr.modus; if (M === "name") { xr.modus = "oeff"; return leiste(); } if (!z) return;
  navigator.vibrate?.(25); const q = [...z.q, scan.weg];
  if (M === "ecken") {
    if (nahErste()) return schliessen();
    if (xr.verdeckt) { xr.verdeckt.push(q); if (xr.verdeckt.length === 4) { const [a, b, c, d] = xr.verdeckt, u = [b[0] - a[0], b[1] - a[1]], v = [d[0] - c[0], d[1] - c[1]], x = u[0] * v[1] - u[1] * v[0]; xr.verdeckt = null; if (Math.abs(x) < .15 * Math.hypot(...u) * Math.hypot(...v)) { leiste(); return melde("Die Punkte liegen auf derselben Wand. Bitte zwei verschiedene Wände."); } const t = ((c[0] - a[0]) * v[1] - (c[1] - a[1]) * v[0]) / x; xr.p.push([a[0] + u[0] * t, a[1] + u[1] * t, scan.weg]); } return leiste(); }
    xr.p.push(q); leiste();
  } else if (M === "hoehe") { xr.raum.h = xr.raum.hs = +z.hoehe.toFixed(3); xr.modus = "name"; sichern(); leiste(); }
  else if (M === "oeff") {
    xr.halb.push({ ...z, q }); if (xr.halb.length < 2) return leiste();
    const [a, b] = xr.halb, unten = Math.max(0, Math.min(a.hoehe, b.hoehe)), oben = Math.max(a.hoehe, b.hoehe); xr.halb = [];
    if (Math.hypot(a.q[0] - b.q[0], a.q[1] - b.q[1]) < .3) { leiste(); return melde("Die Öffnung ist schmaler als 30 cm. Bitte noch einmal."); }
    xr.raum.oeff.push({ art: xr.art, k: a.k, a: a.q, b: b.q, ...(xr.art === "fenster" && oben - unten > .25 && { bruestung: +unten.toFixed(2), hoch: +(oben - unten).toFixed(2) }) }); sichern(); leiste();
  } else if (M === "runde") { const e = scan.raeume[0].start ?? scan.raeume[0].p.reduce((x, y) => ((y[2] ?? 0) < (x[2] ?? 0) ? y : x)), dx = q[0] - e[0], dy = q[1] - e[1]; if (Math.hypot(dx, dy) > 1) return melde("Das ist mehr als 1 Meter neben der ersten Ecke. Ist es die richtige?"); scan.runde = { weg: scan.weg, dx, dy }; xr.s.end(); }
  else if (M === "anker") { xr.anker.push(q); if (xr.anker.length === 2) { const [a, b] = scan.raeume[0].p, [c, d] = xr.anker, w = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(d[1] - c[1], d[0] - c[0]); if (Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - Math.hypot(d[0] - c[0], d[1] - c[1])) > .25) { xr.anker = []; leiste(); return melde("Der Abstand passt nicht zum Scan. Bitte beide Ecken noch einmal."); } const co = Math.cos(w), si = Math.sin(w), mx = (c[0] + d[0]) / 2, my = (c[1] + d[1]) / 2; xr.drehung = { c: co, s: si, x: (a[0] + b[0]) / 2 - (mx * co - my * si), y: (a[1] + b[1]) / 2 - (mx * si + my * co) }; xr.modus = "ecken"; } leiste(); }
};
function malen(v) { // Linien und Maße über das Kamerabild legen
  const c = $("bild"), d = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight; if (c.width !== Math.round(W * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
  const g = c.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = "round";
  const sicht = v.transform.inverse.matrix, pr = v.projectionMatrix, kam = (q, hh = 0) => { const w = zurueckdrehen(q); return mal(sicht, [w[0], (xr.boden ?? 0) + hh, -w[1]]); }, schirm = (k) => { const s = mal(pr, k); return [((s[0] / s[3] + 1) / 2) * W, ((1 - s[1] / s[3]) / 2) * H]; };
  const linie = (a, b, f, br = 4, str = []) => { if (a[2] > -.05 && b[2] > -.05) return null; const kl = (p, q) => { if (p[2] <= -.05) return p; const t = (-.05 - p[2]) / (q[2] - p[2]); return p.map((x, i) => x + (q[i] - x) * t); }, A = schirm(kl(a, b)), B = schirm(kl(b, a)); g.strokeStyle = f; g.lineWidth = br; g.setLineDash(str); g.beginPath(); g.moveTo(...A); g.lineTo(...B); g.stroke(); return [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; };
  const schild = (p, t) => { if (!p) return; g.font = "600 16px system-ui, sans-serif"; const b = g.measureText(t).width + 16; g.fillStyle = "#fff"; g.beginPath(); g.roundRect(p[0] - b / 2, p[1] - 15, b, 30, 8); g.fill(); g.fillStyle = "#18211e"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, p[0], p[1] + 1); };
  const punkt = (q, hh) => { const k = kam(q, hh); if (k[2] > -.05) return; const s = schirm(k); g.setLineDash([]); g.fillStyle = "#fff"; g.strokeStyle = "#1f6f5c"; g.lineWidth = 4; g.beginPath(); g.arc(...s, 8, 0, 7); g.fill(); g.stroke(); };
  for (const r of scan.raeume) { const hell = r === xr.raum; r.p.forEach((a, i) => linie(kam(a), kam(r.p[(i + 1) % r.p.length]), hell ? "#57e0b4" : "#57e0b470", hell ? 4 : 2)); for (const o of r.oeff) { const u = o.bruestung ?? 0, ob = u + (o.hoch ?? 2), E = [[o.a, u], [o.b, u], [o.b, ob], [o.a, ob]]; if (hell) E.forEach((e, i) => linie(kam(...e), kam(...E[(i + 1) % 4]), o.art === "tuer" ? "#ffd166" : "#7cc7ff", 3)); } }
  xr.p.forEach((a, i) => { if (i) schild(linie(kam(xr.p[i - 1]), kam(a), "#57e0b4"), m2(Math.hypot(a[0] - xr.p[i - 1][0], a[1] - xr.p[i - 1][1])) + " m"); });
  const z = xr.ziel; if (z && xr.modus === "ecken" && xr.p.length && !xr.verdeckt) schild(linie(kam(xr.p.at(-1)), kam(z.q), "#ffffff", 3, [8, 8]), m2(Math.hypot(z.q[0] - xr.p.at(-1)[0], z.q[1] - xr.p.at(-1)[1])) + " m");
  for (const q of [...xr.p, ...(xr.verdeckt ?? []), ...xr.anker]) punkt(q); if (z && xr.halb.length) { const a = xr.halb[0]; punkt(a.q, a.hoehe); const E = [[a.q, a.hoehe], [z.q, a.hoehe], [z.q, z.hoehe], [a.q, z.hoehe]]; E.forEach((e, i) => linie(kam(...e), kam(...E[(i + 1) % 4]), "#ffffff", 3, [8, 8])); schild([W / 2, H / 2 + 44], m2(Math.hypot(a.q[0] - z.q[0], a.q[1] - z.q[1])) + " m"); }
  if (z && xr.modus === "hoehe") schild([W / 2, H / 2 + 44], m2(z.hoehe) + " m");
  g.setLineDash([]); g.strokeStyle = z ? "#fff" : "#ffffff80"; g.lineWidth = 3; g.beginPath(); g.arc(W / 2, H / 2, nahErste() ? 22 : 15, 0, 7); g.stroke(); g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(W / 2, H / 2, 3, 0, 7); g.fill();
}
start();
