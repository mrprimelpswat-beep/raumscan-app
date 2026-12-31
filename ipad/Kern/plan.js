// Grundriss: Geometrie, Raumflächen, Bemaßung und SVG. Einheiten in Metern, y zeigt nach Norden.
const rund = (n, s = 1e4) => Math.round(n * s) / s;
const SVG = "http://www.w3.org/2000/svg";
const AUFENTHALT = /^(?!.*(flur|diele|bad|wc|dusch|abstell|hwr|hauswirt|technik|keller|garage|carport|speis|treppe|heiz|lager|wind|ankleide|terrasse|balkon|loggia))/i;

/** Maß wie auf dem Bauplan: ab 1 m in Metern, darunter in cm, halbe Zentimeter hochgestellt. */
export function mass(m) {
  const mm = Math.round(m * 1000), rest = mm % 10;
  const cm = Math.floor(mm / 10);
  const text = cm >= 100 ? `${Math.floor(cm / 100)},${String(cm % 100).padStart(2, "0")}` : String(cm);
  return { text, hoch: rest ? String(rest) : "" };
}
export const flaeche = (a) => a.toFixed(2).replace(".", ",") + " m²";

/** Rohdaten prüfen und in eine einheitliche Form bringen. Gibt null zurück, wenn nichts Zeichenbares da ist. */
export function lesen(roh) {
  const z = (v, sonst) => (Number.isFinite(+v) && v !== null && v !== "" ? +v : sonst);
  const F_ = "([0-9A-F]{6}(:[a-z]+(-\\d+(x\\d+)?)?[sq]?)?(#[0-9a-f]{8})?)?", f_ = (v) => (new RegExp(`^${F_}(/${F_})?(~-?[\\d.]+(,-?[\\d.]+){3},${F_})*$`, "i").test(v ?? "") && v ? [v] : []); // gescannte Farbe mit Material, nach ~ einzelne Wände
  if (!roh || typeof roh !== "object") return null;
  const p = { titel: String(roh.titel ?? "Grundriss"), h: z(roh.h, 2.75), aussen: null, innen: [], tueren: [], fenster: [], raeume: [], frage: [] };
  const punkte = (roh.aussen?.p ?? []).filter((q) => q?.length > 1).map((q) => [z(q[0], 0), z(q[1], 0)]);
  if (punkte.length > 2) p.aussen = { p: punkte, d: z(roh.aussen.d, 0.365) };
  for (const w of roh.innen ?? []) if (w?.length >= 4) p.innen.push([z(w[0], 0), z(w[1], 0), z(w[2], 0), z(w[3], 0), z(w[4], 0.115), w[5] || ""]);
  if (!p.aussen && !p.innen.length) return null;
  const gibt = (id) => (/^a\d+$/.test(id) ? p.aussen && +id.slice(1) < p.aussen.p.length : /^i\d+$/.test(id) && +id.slice(1) < p.innen.length);
  for (const t of roh.tueren ?? []) if (gibt(t?.[0])) p.tueren.push([t[0], z(t[1], 1), z(t[2], 0.885), t[3] === "re" ? "re" : "li", t[4] === "aussen" ? "aussen" : "", ...f_(t[5])]);
  for (const f of roh.fenster ?? []) if (gibt(f?.[0])) p.fenster.push([f[0], z(f[1], 1), z(f[2], 1.26), z(f[3], 0.9), z(f[4], 1.26), ...f_(f[5])]);
  for (const r of roh.raeume ?? []) if (r?.length > 2) p.raeume.push([String(r[0]), z(r[1], 0), z(r[2], 0), ...f_(r[3])]);
  for (const f of roh.frage ?? []) if (f?.length > 1) p.frage.push([z(f[0], 0), z(f[1], 0), String(f[2] ?? "?")]);
  if (Array.isArray(roh.tragend)) p.tragend = roh.tragend.filter(gibt);
  const mo = (roh.moebel ?? []).filter((m) => m?.length > 4 && m[3] > 0 && m[4] > 0).map((m) => [String(m[0]), z(m[1], 0), z(m[2], 0), z(m[3], 1), z(m[4], .6), z(m[5], 0), ...(m[6] > 0 || m[7] ? [z(m[6], 0)] : []), ...(m[7] ? [String(m[7])] : [])]);
  if (mo.length) { p.moebel = mo; if (roh.moebelAus) p.moebelAus = true; }
  if (roh.dach?.form) p.dach = { form: roh.dach.form, neigung: Math.min(z(roh.dach.neigung, 35), 70), first: roh.dach.first === "y" ? "y" : "x" };
  if (roh.treppe?.length >= 4) p.treppe = [z(roh.treppe[0], 0), z(roh.treppe[1], 0), z(roh.treppe[2], 1), z(roh.treppe[3], 3), roh.treppe[4] || "n"];
  return p;
}

/** Wände als Achsen mit Stärke; Außenwände werden von der Außenkante nach innen gerückt. */
export function waende(p) {
  const liste = [];
  if (p.aussen) {
    const q = p.aussen.p, n = q.length, d = p.aussen.d;
    let fl = 0;
    q.forEach((a, i) => { const b = q[(i + 1) % n]; fl += a[0] * b[1] - b[0] * a[1]; });
    const seite = fl > 0 ? 1 : -1; // Umlaufsinn bestimmt, wo innen ist
    q.forEach((a, i) => {
      const b = q[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
      const r = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], innen = [-r[1] * seite, r[0] * seite];
      liste.push({ id: "a" + i, a: [a[0] + innen[0] * d / 2, a[1] + innen[1] * d / 2], b: [b[0] + innen[0] * d / 2, b[1] + innen[1] * d / 2], r, innen, l, d, art: "" });
    });
  }
  p.innen.forEach((w, i) => {
    const l = Math.hypot(w[2] - w[0], w[3] - w[1]) || 1e-6, r = [(w[2] - w[0]) / l, (w[3] - w[1]) / l];
    liste.push({ id: "i" + i, a: [w[0], w[1]], b: [w[2], w[3]], r, innen: [-r[1], r[0]], l, d: w[4], art: w[5] });
  });
  // Endet eine Innenwand knapp vor einer anderen Wand, bis zu ihr verlängern (kleine Rundungslücken schließen)
  for (const w of liste) {
    w.va = w.vb = 0;
    if (w.id[0] === "i") for (const [ende, sinn, k] of [[w.a, -1, "va"], [w.b, 1, "vb"]]) for (const q of liste) {
      const quer = q.r[0] * w.r[1] - q.r[1] * w.r[0];
      if (q === w || Math.abs(quer) < 0.2) continue;
      const dx = ende[0] - q.a[0], dy = ende[1] - q.a[1], t = dx * q.r[0] + dy * q.r[1], ab = q.r[0] * dy - q.r[1] * dx, weg = Math.abs(ab) - q.d / 2;
      if (t < -q.d || t > q.l + q.d || weg <= 0 || weg > 0.15 || Math.sign(quer * sinn) === Math.sign(ab)) continue;
      w[k] = Math.max(w[k], (weg + 0.001) / Math.abs(quer));
    }
  }
  const A = liste.filter((w) => w.id[0] === "a"); // einspringende Ecken schließen, sonst bleibt dort ein Loch in der Wand
  A.forEach((w, i) => { const v = A[(i + A.length - 1) % A.length], aus = v.r[0] * w.innen[0] + v.r[1] * w.innen[1]; if (aus > 0.01) w.va = v.vb = v.d * Math.min(aus / (1 + v.r[0] * w.r[0] + v.r[1] * w.r[1]), 1.5); });
  return liste;
}

export function grenzen(p) {
  const x = [], y = [];
  (p.aussen?.p ?? []).forEach((q) => { x.push(q[0]); y.push(q[1]); });
  p.innen.forEach((w) => { x.push(w[0], w[2]); y.push(w[1], w[3]); });
  return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) };
}

/**
 * Raumflächen. Bei rechtwinkligen Grundrissen exakt: das Raster liegt genau auf den Wandkanten.
 * Schräge Wände: feines Raster, Ergebnis als „ca.“ markiert.
 */
export function raeume(p, ws = waende(p)) {
  if (!p.raeume.length) return [];
  const schraeg = ws.some((w) => Math.min(Math.abs(w.r[0]), Math.abs(w.r[1])) > 1e-3);
  const g = grenzen(p), rand = 0.5;
  const kanten = (k) => {
    if (schraeg) { const n = 260, a = g[k + "0"] - rand, b = g[k + "1"] + rand; return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); }
    const i = k === "x" ? 0 : 1, s = new Set([g[k + "0"] - rand, g[k + "1"] + rand]);
    for (const w of ws) for (const q of [[w.a[0] - w.r[0] * w.va, w.a[1] - w.r[1] * w.va], [w.b[0] + w.r[0] * w.vb, w.b[1] + w.r[1] * w.vb]]) { const quer = Math.abs(w.r[i]) < 0.5; quer ? (s.add(rund(q[i] - w.d / 2)), s.add(rund(q[i] + w.d / 2))) : s.add(rund(q[i])); }
    return [...s].sort((a, b) => a - b);
  };
  const X = kanten("x"), Y = kanten("y"), nx = X.length - 1, ny = Y.length - 1, zelle = new Int16Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cx = (X[i] + X[i + 1]) / 2, cy = (Y[j] + Y[j + 1]) / 2;
    for (const w of ws) {
      const dx = cx - w.a[0], dy = cy - w.a[1], t = dx * w.r[0] + dy * w.r[1], q = Math.abs(dx * w.r[1] - dy * w.r[0]);
      if (q < w.d / 2 && t > -w.va - 1e-3 && t < w.l + w.vb + 1e-3) { zelle[j * nx + i] = -1; break; }
    }
  }
  const suche = (A, v) => A.findIndex((_, i) => v >= A[i] && v < A[i + 1]);
  const orte = [];
  p.raeume.forEach(([name, x, y], nr) => {
    const r = { name, x, y, a: 0, offen: false, ca: schraeg, x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, licht: 0 };
    orte.push(r);
    const i0 = suche(X, x), j0 = suche(Y, y);
    if (i0 >= 0 && j0 >= 0 && zelle[j0 * nx + i0] > 0) { r.mit = orte[zelle[j0 * nx + i0] - 1]; r.offen = true; return; } // zwei Namen, keine Wand dazwischen
    if (i0 < 0 || j0 < 0 || zelle[j0 * nx + i0]) { r.offen = true; return; }
    const stapel = [[i0, j0]]; zelle[j0 * nx + i0] = nr + 1;
    while (stapel.length) {
      const [i, j] = stapel.pop();
      if (!i || !j || i === nx - 1 || j === ny - 1) r.offen = true;
      r.a += (X[i + 1] - X[i]) * (Y[j + 1] - Y[j]);
      r.x0 = Math.min(r.x0, X[i]); r.x1 = Math.max(r.x1, X[i + 1]); r.y0 = Math.min(r.y0, Y[j]); r.y1 = Math.max(r.y1, Y[j + 1]);
      for (const [u, v] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]])
        if (u >= 0 && v >= 0 && u < nx && v < ny && !zelle[v * nx + u]) { zelle[v * nx + u] = nr + 1; stapel.push([u, v]); }
    }
  });
  for (const [id, t, b, , h] of p.fenster) { // Fensterfläche dem Raum dahinter gutschreiben
    const w = ws.find((q) => q.id === id), m = [w.a[0] + w.r[0] * t, w.a[1] + w.r[1] * t];
    for (const s of [1, -1]) {
      const i = suche(X, m[0] + w.innen[0] * s * (w.d / 2 + 0.03)), j = suche(Y, m[1] + w.innen[1] * s * (w.d / 2 + 0.03));
      const r = i >= 0 && j >= 0 && orte[zelle[j * nx + i] - 1];
      if (r) r.licht += b * h;
    }
  }
  for (const r of orte) if (r.mit) Object.assign(r, { x0: r.mit.x0, x1: r.mit.x1, y0: r.mit.y0, y1: r.mit.y1 });
  for (const r of orte) r.frei = (x0, x1, y0, y1) => { // liegt das Rechteck ganz im Raum?
    const nr = orte.indexOf(r.mit ?? r) + 1; let n = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (X[i] < x1 && X[i + 1] > x0 && Y[j] < y1 && Y[j + 1] > y0) { if (zelle[j * nx + i] !== nr) return false; n++; }
    return n > 0;
  };
  for (const r of orte) r.dunkel = !r.offen && r.a > 6 && AUFENTHALT.test(r.name) && r.licht < r.a / 8;
  return orte;
}

const el = (name, werte = {}, kinder = []) => {
  const e = document.createElementNS(SVG, name);
  for (const k in werte) if (werte[k] !== undefined) e.setAttribute(k, werte[k]);
  e.append(...[].concat(kinder));
  return e;
};
export { el };

/** Zeichnet den Plan. opt: klein (Vorschau ohne Bemaßung), rand (Meter), wahl (hervorgehobenes Element) */
export function zeichne(p, opt = {}) {
  const g = grenzen(p), klein = opt.klein, rand = opt.rand ?? (klein ? 0.5 : 2.1);
  const B = opt.blick ?? { x: g.x0 - rand, y: g.y0 - rand, b: g.x1 - g.x0 + 2 * rand, h: g.y1 - g.y0 + 2 * rand };
  const s = el("svg", { viewBox: `${B.x} ${-(B.y + B.h)} ${B.b} ${B.h}`, class: "plan" + (klein ? " klein" : ""), role: "img", "aria-label": `Grundriss ${p.titel}` });
  const ws = waende(p), wand = Object.fromEntries(ws.map((w) => [w.id, w]));
  const P = (q) => `${rund(q[0])},${rund(-q[1])}`, linie = (a, b, c, m = {}) => el("line", { x1: rund(a[0]), y1: rund(-a[1]), x2: rund(b[0]), y2: rund(-b[1]), class: c, ...m });
  const an = (w, t, q = 0) => [w.a[0] + w.r[0] * t + w.innen[0] * q, w.a[1] + w.r[1] * t + w.innen[1] * q];
  const schrift = klein ? 0.42 : Math.max(0.22, Math.min(0.4, B.b / 44));

  if (p.aussen) s.append(el("path", { d: "M" + p.aussen.p.map(P).join("L") + "Z", class: "boden" }));
  const rs = raeume(p, ws);

  if (p.treppe) {
    const [x, y, b, l, r] = p.treppe, hoch = r === "n" || r === "s", [w, h] = hoch ? [b, l] : [l, b], n = Math.max(3, Math.round(l / 0.27));
    const t = el("g", { class: "treppe" }, el("rect", { x, y: -(y + h), width: w, height: h }));
    for (let i = 1; i < n; i++) { const k = (l * i) / n; t.append(hoch ? linie([x, y + k], [x + w, y + k]) : linie([x + k, y], [x + k, y + h])); }
    const v = { n: [[x + w / 2, y + 0.15], [x + w / 2, y + h - 0.15]], s: [[x + w / 2, y + h - 0.15], [x + w / 2, y + 0.15]], o: [[x + 0.15, y + h / 2], [x + w - 0.15, y + h / 2]], w: [[x + w - 0.15, y + h / 2], [x + 0.15, y + h / 2]] }[r] ?? [[x, y], [x, y]];
    const u = [Math.sign(v[1][0] - v[0][0]), Math.sign(v[1][1] - v[0][1])];
    t.append(el("path", { d: `M${P(v[0])}L${P(v[1])}M${P([v[1][0] - u[0] * 0.22 - u[1] * 0.12, v[1][1] - u[1] * 0.22 - u[0] * 0.12])}L${P(v[1])}L${P([v[1][0] - u[0] * 0.22 + u[1] * 0.12, v[1][1] - u[1] * 0.22 + u[0] * 0.12])}`, class: "lauf" }));
    s.append(t);
  }

  if (!p.moebelAus) p.moebel?.forEach(([art, x, y, b, t, w], i) => { // Vorderkante liegt bei Drehung 0 unten
    const m = el("g", { class: "moebel" + (opt.wahl === "m" + i ? " wahl" : ""), "data-id": "m" + i, transform: `translate(${rund(x)} ${rund(-y)}) rotate(${-w})` }, [el("title", {}, `${art} ${b.toFixed(2).replace(".", ",")} × ${t.toFixed(2).replace(".", ",")} m`), el("rect", { x: -b / 2, y: -t / 2, width: b, height: t, rx: Math.min(b, t) * .06 })]), s_ = (x1, y1, x2, y2) => m.append(el("line", { x1: rund(x1), y1: rund(y1), x2: rund(x2), y2: rund(y2) }));
    if (art === "Bett") s_(-b / 2, -t / 2 + Math.min(.45, t / 3), b / 2, -t / 2 + Math.min(.45, t / 3));
    else if (/Sofa|Sessel|Stuhl/.test(art)) s_(-b / 2, -t / 2 + t * .22, b / 2, -t / 2 + t * .22);
    else if (/chrank|Regal/.test(art)) { s_(-b / 2, t / 2, b / 2, -t / 2); if (art !== "Regal") s_(-b / 2, -t / 2, b / 2, t / 2); }
    s.append(m);
  });

  // Wände: Außenwand als geschlossener Zug (saubere Ecken), Innenwände bis zur Achse der Anschlusswand
  if (p.aussen) s.append(el("path", { d: "M" + ecken(ws.filter((w) => w.id[0] === "a")).map(P).join("L") + "Z", class: "wand", "stroke-width": p.aussen.d }));
  for (const w of ws) {
    if (w.id[0] === "i") s.append(linie(an(w, -w.va), an(w, w.l + w.vb), "wand " + w.art, { "stroke-width": w.d, "data-id": w.id }));
    if (p.tragend?.includes(w.id)) s.append(linie(an(w, -w.va), an(w, w.l + w.vb), "wand tragend", { "stroke-width": w.d }));
    if (opt.greifbar) s.append(linie(an(w, 0), an(w, w.l), "griff" + (opt.wahl === w.id ? " wahl" : ""), { "stroke-width": Math.max(w.d, 0.3), "data-id": w.id }));
  }
  p.fenster.forEach(([id, t, b], i) => {
    const w = wand[id], d = w.d / 2, e = el("g", { class: "oeffnung" + (opt.wahl === "f" + i ? " wahl" : ""), "data-id": "f" + i });
    e.append(el("path", { d: `M${P(an(w, t - b / 2, -d))}L${P(an(w, t + b / 2, -d))}L${P(an(w, t + b / 2, d))}L${P(an(w, t - b / 2, d))}Z`, class: "loch" }));
    for (const q of [-d, -d * 0.15, d * 0.15, d]) e.append(linie(an(w, t - b / 2, q), an(w, t + b / 2, q), Math.abs(q) < d ? "glas" : "fein"));
    s.append(e);
  });
  const boegen = []; // Türflügel und Möbel: Beschriftungen weichen ihnen aus
  if (!p.moebelAus) p.moebel?.forEach(([, x, y, b, t, w]) => { const c = Math.abs(Math.cos((w * Math.PI) / 180)), q = Math.abs(Math.sin((w * Math.PI) / 180)), X = (b * c + t * q) / 2, Y = (b * q + t * c) / 2; boegen.push([x - X, x + X, y - Y, y + Y]); });
  p.tueren.forEach(([id, t, b, an_, auf], i) => {
    const w = wand[id], d = w.d / 2, sinn = auf === "aussen" ? -1 : 1, e = el("g", { class: "oeffnung" + (opt.wahl === "t" + i ? " wahl" : ""), "data-id": "t" + i });
    const band = an_ === "li" ? t - b / 2 : t + b / 2, zu = an_ === "li" ? t + b / 2 : t - b / 2;
    e.append(el("path", { d: `M${P(an(w, t - b / 2, -d))}L${P(an(w, t + b / 2, -d))}L${P(an(w, t + b / 2, d))}L${P(an(w, t - b / 2, d))}Z`, class: "loch" }));
    const A = an(w, band, d * sinn), O = an(w, band, d * sinn + b * sinn), Z = an(w, zu, d * sinn);
    const Q = [O[0] + Z[0] - A[0], O[1] + Z[1] - A[1]]; boegen.push([Math.min(A[0], Q[0]), Math.max(A[0], Q[0]), Math.min(A[1], Q[1]), Math.max(A[1], Q[1])]);
    const kreuz = (O[0] - A[0]) * (Z[1] - A[1]) - (O[1] - A[1]) * (Z[0] - A[0]);
    e.append(el("path", { d: `M${P(O)}A${b} ${b} 0 0 ${kreuz > 0 ? 0 : 1} ${P(Z)}`, class: "bogen" }), linie(A, O, "blatt"));
    s.append(e);
  });

  for (const r of rs) {
    const breit = r.offen && !r.mit ? 9 : r.x1 - r.x0, hoch = r.offen && !r.mit ? 9 : r.y1 - r.y0, gr = Math.min(schrift * 1.15, (breit * 1.55) / Math.max(r.name.length, 6), hoch / (klein ? 1.5 : r.dunkel ? 4 : 3)), t = el("g", { class: "raum" + (r.dunkel ? " dunkel" : ""), "data-id": "r" + rs.indexOf(r) });
    const tief = gr * (klein ? 0.3 : r.dunkel ? 2.6 : 1.6); // Beschriftung bleibt zwischen den Wänden
    const lb = Math.max(r.name.length * gr * 0.3, klein ? 0 : gr * 2), kiste = (x, y) => [x - lb, x + lb, y - tief, y + gr], stoert = (k) => boegen.some((q) => q[0] < k[1] && q[1] > k[0] && q[2] < k[3] && q[3] > k[2]);
    let ry = r.offen ? r.y : Math.max(Math.min(r.y, r.y1 - gr), r.y0 + Math.min(tief, r.y1 - r.y0 - gr));
    let rx = r.x;
    if ((!r.offen || r.mit) && (stoert(kiste(rx, ry)) || !r.frei(...kiste(rx, ry)))) {
      let best = 1e9; const x0 = rx, y0 = ry;
      for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) {
        const x = r.x0 + ((r.x1 - r.x0) * i) / 16, y = r.y0 + ((r.y1 - r.y0) * j) / 16, k = kiste(x, y), weg = Math.hypot(x - x0, y - y0);
        if (weg < best && !stoert(k) && r.frei(...k)) { best = weg; rx = x; ry = y; }
      }
    }
    t.append(el("text", { x: rx, y: -ry, "font-size": gr, class: "name" }, r.name));
    if (!klein) {
      t.append(el("text", { x: rx, y: -ry + gr * 1.25, "font-size": gr * 0.82, class: "fl" }, r.mit ? `offen zu ${r.mit.name}` : r.offen ? "nicht umschlossen" : (r.ca ? "ca. " : "") + flaeche(r.a)));
      if (r.dunkel) t.append(el("text", { x: rx, y: -ry + gr * 2.3, "font-size": gr * 0.72, class: "warn" }, r.licht ? `Fenster nur 1/${Math.round(r.a / r.licht)} der Fläche` : "kein Fenster"));
    }
    s.append(t);
  }
  for (const [x, y, t] of p.frage) s.append(el("g", { class: "frage" }, [el("circle", { cx: x, cy: -y, r: schrift * 0.85 }), el("text", { x, y: -y + schrift * 0.35, "font-size": schrift }, "?"), el("text", { x, y: -y + schrift * 1.9, "font-size": schrift * 0.8 }, klein ? "" : t)]));

  if (!klein) { bemassen(p, ws, g, s, schrift, linie); nordpfeil(s, B); }
  return s;
}

function ecken(ws) { // Achsen benachbarter Außenwände schneiden
  return ws.map((w, i) => {
    const v = ws[(i + ws.length - 1) % ws.length], k = v.r[0] * w.r[1] - v.r[1] * w.r[0];
    if (Math.abs(k) < 1e-6) return w.a;
    const t = ((w.a[0] - v.a[0]) * w.r[1] - (w.a[1] - v.a[1]) * w.r[0]) / k;
    return [v.a[0] + v.r[0] * t, v.a[1] + v.r[1] * t];
  });
}
export { ecken };

function kette(s, linie, schrift, a, r, aus, abstand, stellen) {
  const q = (t) => [a[0] + r[0] * t + aus[0] * abstand, a[1] + r[1] * t + aus[1] * abstand], g = el("g", { class: "mass" });
  const waag = Math.abs(r[0]) > 0.5, k = 0.09;
  g.append(linie(q(stellen[0]), q(stellen.at(-1))));
  stellen.forEach((t, i) => {
    const m = q(t);
    g.append(linie([m[0] - k, m[1] - k], [m[0] + k, m[1] + k], "strich"), linie([m[0] - aus[0] * 0.2, m[1] - aus[1] * 0.2], [m[0] + aus[0] * 0.12, m[1] + aus[1] * 0.12], "hilf"));
    if (!i) return;
    const l = t - stellen[i - 1], { text, hoch } = mass(l), n = q((t + stellen[i - 1]) / 2), eng = l < schrift * (text.length + hoch.length * 0.7) * 0.56;
    const ab = schrift * (eng ? 1.05 : 0.28), T = el("text", { "font-size": eng ? schrift * 0.8 : schrift, transform: waag ? `translate(${rund(n[0])} ${rund(-n[1] - ab)})` : `translate(${rund(n[0] - ab)} ${rund(-n[1])}) rotate(-90)` }, text);
    if (hoch) T.append(el("tspan", { "font-size": schrift * 0.62, dy: -schrift * 0.32 }, hoch));
    g.append(T);
  });
  s.append(g);
}

function bemassen(p, ws, g, s, schrift, linie) {
  if (!p.aussen) return;
  const erledigt = new Set();
  for (const w of ws.filter((x) => x.id[0] === "a")) {
    if (Math.min(Math.abs(w.r[0]), Math.abs(w.r[1])) > 1e-3) continue;
    const aus = [-w.innen[0], -w.innen[1]], oeff = [...p.tueren, ...p.fenster].filter((o) => o[0] === w.id).flatMap((o) => [o[1] - o[2] / 2, o[1] + o[2] / 2]).sort((a, b) => a - b);
    const a = p.aussen.p[+w.id.slice(1)], seite = aus.map(Math.round).join(), rand = { "0,-1": g.y0 - a[1], "0,1": a[1] - g.y1, "-1,0": g.x0 - a[0], "1,0": a[0] - g.x1 }[seite];
    const versatz = Math.abs(rand); // zurückspringende Wände bekommen ihre Kette auf derselben Linie
    if (oeff.length) kette(s, linie, schrift, a, w.r, aus, 0.62 + versatz, [0, ...oeff.filter((v, i) => !i || v - oeff[i - 1] > 0.004), w.l].map((v) => Math.min(Math.max(v, 0), w.l)));
    const gesamt = Math.abs(w.r[0]) > 0.5 ? g.x1 - g.x0 : g.y1 - g.y0;
    if (w.l < gesamt - 0.01 && !oeff.length && w.l > 0.6) kette(s, linie, schrift, a, w.r, aus, 0.62 + versatz, [0, w.l]);
    if (!erledigt.has(seite) && (seite === "0,-1" || seite === "-1,0")) {
      erledigt.add(seite);
      seite === "0,-1" ? kette(s, linie, schrift, [g.x0, g.y0], [1, 0], [0, -1], 1.3, [0, gesamt]) : kette(s, linie, schrift, [g.x0, g.y0], [0, 1], [-1, 0], 1.3, [0, gesamt]);
    }
  }
}

function nordpfeil(s, B) {
  const x = B.x + B.b - 0.6, y = -(B.y + B.h) + 0.75;
  s.append(el("g", { class: "nord", transform: `translate(${x} ${y})` }, [el("circle", { r: 0.34 }), el("path", { d: "M0,-0.34L0.13,0.22L0,0.12Z", class: "voll" }), el("path", { d: "M0,-0.34L-0.13,0.22L0,0.12Z" }), el("text", { y: -0.42, "font-size": 0.24 }, "N")]));
}
