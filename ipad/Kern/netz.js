// Aus dem 3D-Netz des Scans werden einzelne Möbel: Höhenkarte des Raums, in Stücke gleicher Höhe zerlegt, ausgerichtet an den Wänden.
// Netz: { v: Float32Array (Welt x, y, z), c: Uint8Array (RGB je Ecke), f: Uint32Array, k: Uint8Array (Klasse je Dreieck aus ARKit, 0 = unbekannt) }. Plan x = Welt x, Plan y = -Welt z.
import { kante } from "./lidar.js";
const Z = .05, FEIN = .025, VERSATZ = 1024, KLASSE = { tisch: 4, sitz: 5 };
export const ARTEN = ["Bett", "Sofa", "Sessel", "Tisch", "Stuhl", "Schreibtisch", "Schrank", "Regal", "Kommode", "Küchenzeile", "Kühlschrank", "Waschmaschine", "Waschtisch", "Badewanne", "WC", "Kleiderstange", "Anderes"];
const quantil = (L, q) => { const S = [...L].sort((a, b) => a - b); return S[Math.max(0, Math.min(S.length - 1, Math.round(q * (S.length - 1))))]; };
const innen = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
const wandweit = (E, x, y) => { let m = 1e9; for (const e of E) { const dx = x - e.a[0], dy = y - e.a[1], t = Math.max(0, Math.min(e.l, dx * e.r[0] + dy * e.r[1])); m = Math.min(m, Math.hypot(dx - e.r[0] * t, dy - e.r[1] * t)); } return m; };

/** Farben aus dem Kamerabild, je Würfel von 2,5 cm. Trägt das mitwachsende Modell und färbt später das Netz. */
export class Farbraum {
  constructor(max = 260000) { this.max = max; this.n = 0; this.ort = new Float32Array(max * 3); this.rgb = new Uint8Array(max * 3); this.blick = new Int8Array(max * 3); this.zahl = new Uint8Array(max); this.wo = new Map(); }
  schluessel(x, y, z) { return ((Math.floor(x / FEIN) + VERSATZ) * 2048 + Math.floor(y / FEIN) + VERSATZ) * 2048 + Math.floor(z / FEIN) + VERSATZ; }
  /** T: Tiefen in mm, F: RGB je Tiefenpunkt, beide w × h; M und P wie beim Messkern */
  dazu(T, F, w, h, M, P) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const q = j * w + i, d = T[q] / 1000; if (!(d > .25 && d < 4.6)) continue; const a = ((2 * (i + .5)) / w - 1 + P[2]) * d / P[0], b = (1 - (2 * (j + .5)) / h + P[3]) * d / P[1];
      const x = M[0] * a + M[4] * b - M[8] * d + M[12], y = M[1] * a + M[5] * b - M[9] * d + M[13], z = M[2] * a + M[6] * b - M[10] * d + M[14], k = this.schluessel(x, y, z); let n = this.wo.get(k);
      if (n === undefined) { if (this.n >= this.max) continue; n = this.n++; this.wo.set(k, n); this.ort.set([x, y, z], 3 * n); const l = Math.hypot(M[12] - x, M[13] - y, M[14] - z) || 1; this.blick.set([(M[12] - x) / l * 120, (M[13] - y) / l * 120, (M[14] - z) / l * 120], 3 * n); }
      const s = Math.min(12, ++this.zahl[n]); this.zahl[n] = s; for (let c = 0; c < 3; c++) this.rgb[3 * n + c] += (F[3 * q + c] - this.rgb[3 * n + c]) / s; // gleitendes Mittel
    }
  }
  /** Netz einfärben; Ecken ohne Farbe übernehmen die eines Nachbarn, sonst Grau */
  faerbe(netz) {
    const { v, f } = netz, n = v.length / 3, c = new Uint8Array(v.length), da = new Uint8Array(n);
    for (let i = 0; i < n; i++) { let s = [0, 0, 0, 0]; for (let r = 0; r < 2 && !s[3]; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let d = -r; d <= r; d++) { const k = this.wo.get(this.schluessel(v[3 * i] + a * FEIN, v[3 * i + 1] + b * FEIN, v[3 * i + 2] + d * FEIN)); if (k !== undefined) { s[0] += this.rgb[3 * k]; s[1] += this.rgb[3 * k + 1]; s[2] += this.rgb[3 * k + 2]; s[3]++; } } if (s[3]) { da[i] = 1; for (let q = 0; q < 3; q++) c[3 * i + q] = s[q] / s[3]; } }
    for (let lauf = 0; lauf < 4; lauf++) for (let t = 0; t < f.length; t += 3) { const L = [f[t], f[t + 1], f[t + 2]], g = L.find((q) => da[q]); if (g !== undefined) for (const q of L) if (!da[q]) { da[q] = 1; c.copyWithin(3 * q, 3 * g, 3 * g + 3); } }
    for (let i = 0; i < n; i++) if (!da[i]) c.fill(150, 3 * i, 3 * i + 3); netz.c = c; return netz;
  }
}

/** Datei ↔ Netz: "RN1\0", Zahl der Ecken, Zahl der Dreiecke, Ecken (float32), Dreiecke (uint32), Klassen (uint8), Farben (uint8, darf fehlen) */
export function liesNetz(puffer) {
  const k = new Uint32Array(puffer, 0, 3), n = k[1], m = k[2]; if (k[0] !== 0x00314e52 || puffer.byteLength < 12 + n * 12 + m * 13) return null; let o = 12; const v = new Float32Array(puffer, o, n * 3); o += n * 12; const f = new Uint32Array(puffer, o, m * 3); o += m * 12; const kl = new Uint8Array(puffer, o, m); o += m;
  return { v, f, k: kl, c: puffer.byteLength >= o + n * 3 ? new Uint8Array(puffer, o, n * 3) : new Uint8Array(n * 3).fill(150) };
}
export function schreibNetz({ v, f, k, c }) { const n = v.length / 3, m = f.length / 3, b = new ArrayBuffer(12 + n * 12 + m * 13 + n * 3); new Uint32Array(b, 0, 3).set([0x00314e52, n, m]); new Float32Array(b, 12, n * 3).set(v); new Uint32Array(b, 12 + n * 12, m * 3).set(f); new Uint8Array(b, 12 + n * 12 + m * 12, m).set(k); new Uint8Array(b, 12 + n * 12 + m * 13, n * 3).set(c); return b; }
/** Nur der Raum mit etwas Rand, Ecken im Raster `grob` zusammengelegt. */
export function zuschnitt({ v, f, k, c }, wahl, grob) {
  const n = v.length / 3, neu = new Int32Array(n).fill(-1), M = new Map(), V = [], C = [], N = []; const F = [], K = [];
  for (let t = 0; t < f.length; t += 3) { if (!wahl(t / 3, f[t], f[t + 1], f[t + 2])) continue; const q = [0, 1, 2].map((e) => { const i = f[t + e]; if (neu[i] < 0) { const s = grob ? `${Math.floor(v[3 * i] / grob)}/${Math.floor(v[3 * i + 1] / grob)}/${Math.floor(v[3 * i + 2] / grob)}` : i; let z = M.get(s); if (z === undefined) { z = N.length; M.set(s, z); N.push(0); V.push(0, 0, 0); C.push(0, 0, 0); } N[z]++; for (let a = 0; a < 3; a++) { V[3 * z + a] += v[3 * i + a]; C[3 * z + a] += c[3 * i + a]; } neu[i] = z; } return neu[i]; }); if (q[0] !== q[1] && q[1] !== q[2] && q[0] !== q[2]) { F.push(...q); K.push(k[t / 3]); } }
  N.forEach((z, i) => { for (let a = 0; a < 3; a++) { V[3 * i + a] /= z; C[3 * i + a] /= z; } }); return { v: Float32Array.from(V), f: Uint32Array.from(F), k: Uint8Array.from(K), c: Uint8Array.from(C) };
}

/** Offene Türblätter: senkrechte Fläche in Türbreite, die an einer Türkante hängt. */
export function tuerblaetter(P, r) {
  const B = []; for (const [nr, o] of r.oeff.entries()) { if (o.art !== "tuer") continue; const e = kante(r.p, o.wand), b = o.bis - o.von; let best = null;
    for (const [t, s] of [[o.von, 1], [o.bis, -1]]) { const a = [e.a[0] + e.r[0] * t, e.a[1] + e.r[1] * t]; for (let w = 15; w <= 175; w += 5) { const g = (w * Math.PI) / 180, u = [e.r[0] * Math.cos(g) * s + e.n[0] * Math.sin(g), e.r[1] * Math.cos(g) * s + e.n[1] * Math.sin(g)], S = new Set(), q = [-u[1], u[0]]; let vor = 0; for (const [x, y, h] of P) { const dx = x - a[0], dy = y - a[1], l = dx * u[0] + dy * u[1]; if (l < .05 || l > b * .95 || h < .2 || h > 1.95) continue; const d = dx * q[0] + dy * q[1]; if (Math.abs(d) < .06) S.add(Math.floor(l / .1) * 40 + Math.floor(h / .15)); } const voll = S.size / (Math.max(1, Math.round(b * .9 / .1)) * 12); if (!best || voll > best.voll) best = { voll, a, u, q, b, nr }; } }
    if (best?.voll > .6) B.push(best); }
  return B;
}
/** Benennt nach Maß; nur ein Vorschlag, der Nutzer kann ihn ändern. */
function benenne(l, t, h, anteilTisch, anteilSitz) {
  const lang = Math.max(l, t), kurz = Math.min(l, t); if (lang > 1.75 && kurz > .75 && h < .95 && h > .25 && (kurz > 1.15 || h < .65 || anteilSitz < .25)) return "Bett"; if (h > 1.45) return kurz < .75 || lang > 1 ? "Schrank" : "Anderes";
  if (anteilSitz > .25 || (lang < .72 && kurz > .3 && h > .7 && h < 1.15)) return lang > 1.3 ? "Sofa" : lang > .7 && kurz > .7 ? "Sessel" : "Stuhl";
  if (h > .6 && h < .85 && (lang > .7 || anteilTisch > .3)) return lang > 1.15 && kurz < 1.05 ? "Schreibtisch" : "Tisch"; if (h >= .85 && kurz < .75) return "Kommode"; return "Anderes";
}
/** r: { p, oeff: [{ art, wand, von, bis }], h, boden }. Ergebnis: Möbel mit Rechteck a–b (Vorderkante), c (Tiefe) wie beim Handy, Höhe und Zuordnung der Netzecken. */
export function zerlege(netz, r) {
  const E = r.p.map((_, i) => kante(r.p, i)), H = r.h ?? 2.5, n = netz.v.length / 3, lang = [...E].sort((a, b) => b.l - a.l)[0], w = Math.atan2(lang.r[1], lang.r[0]), c = Math.cos(w), s = Math.sin(w), hin = (x, y) => [x * c + y * s, -x * s + y * c], her = (u, v) => [u * c - v * s, u * s + v * c];
  const P = [], nr = []; for (let i = 0; i < n; i++) { const x = netz.v[3 * i], y = -netz.v[3 * i + 2], h = netz.v[3 * i + 1] - r.boden; if (h < .07 || h > H - .12 || !innen(r.p, x, y) || wandweit(E, x, y) < .045) continue; P.push([x, y, h]); nr.push(i); }
  const blatt = tuerblaetter(P, r), zu = new Uint8Array(n), Q = []; P.forEach((q, i) => { if (blatt.some((b) => { const dx = q[0] - b.a[0], dy = q[1] - b.a[1], l = dx * b.u[0] + dy * b.u[1], d = dx * b.q[0] + dy * b.q[1]; return l > -.03 && l < b.b + .05 && Math.abs(d) < .09 && q[2] < 2.15; })) zu[nr[i]] = 255; else Q.push([...hin(q[0], q[1]), q[2], nr[i]]); });
  if (!Q.length) return { moebel: [], zu, tuerblatt: blatt.length };
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity; for (const q of Q) { u0 = Math.min(u0, q[0]); v0 = Math.min(v0, q[1]); u1 = Math.max(u1, q[0]); v1 = Math.max(v1, q[1]); } const B = Math.ceil((u1 - u0) / Z) + 1, T = Math.ceil((v1 - v0) / Z) + 1, zelle = (q) => Math.floor((q[1] - v0) / Z) * B + Math.floor((q[0] - u0) / Z), S = Array.from({ length: B * T }, () => []);
  for (const q of Q) S[zelle(q)].push(q[2]);
  // Oberkante je Feld: was vom Boden aus ohne große Lücke erreichbar ist. Lampen und Hängeschränke hängen frei und zählen nicht.
  const top = new Float32Array(B * T); S.forEach((L, i) => { if (L.length < 1) return; L.sort((a, b) => a - b); let t = 0; for (const h of L) { if (h - t > (t ? .75 : .95)) break; t = h; } top[i] = t > .12 ? t : 0; });
  const glatt = top.map((t, i) => { const x = i % B, y = (i / B) | 0, N = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (x + a >= 0 && x + a < B && y + b >= 0 && y + b < T) N.push(top[(y + b) * B + x + a]); const da = N.filter((q) => q > 0); return da.length < (t ? 3 : 6) ? 0 : quantil(da, .5); });
  const nb = (i) => { const x = i % B, y = (i / B) | 0, L = []; if (x) L.push(i - 1); if (x < B - 1) L.push(i + 1); if (y) L.push(i - B); if (y < T - 1) L.push(i + B); return L; };
  const R = new Int32Array(B * T).fill(-1); let G = []; for (let i = 0; i < R.length; i++) { if (!glatt[i] || R[i] >= 0) continue; const st = [i], L = []; R[i] = G.length; while (st.length) { const k = st.pop(); L.push(k); for (const q of nb(k)) if (glatt[q] && R[q] < 0 && Math.abs(glatt[q] - glatt[k]) < .1) { R[q] = G.length; st.push(q); } } G.push(L); }
  const mass = (L) => { const X = L.map((k) => k % B), Y = L.map((k) => (k / B) | 0); return [Math.min(...X), Math.max(...X) + 1, Math.min(...Y), Math.max(...Y) + 1]; }, hoch = (L) => quantil(L.map((k) => glatt[k]), .5);
  for (let lauf = 0; lauf < 400; lauf++) { // Aufsätze, Lehnen und Krümel dem Nachbarn zuschlagen, das Kleinste zuerst
    let tat = false; for (const i of G.map((L, i) => i).filter((i) => G[i]).sort((a, b) => G[a].length - G[b].length)) {
      const L = G[i], K = new Map(); let rand = 0; for (const k of L) for (const q of nb(k)) if (R[q] !== i) { rand++; if (R[q] >= 0) K.set(R[q], (K.get(R[q]) ?? 0) + 1); } if (!K.size) continue; const [j, z] = [...K].sort((a, b) => b[1] - a[1])[0], A = L.length * Z * Z, g = mass(L), eng = Math.min(g[1] - g[0], g[3] - g[2]) * Z, h = hoch(L), hj = hoch(G[j]), beide = mass([...L, ...G[j]]), gross = Math.max(beide[1] - beide[0], beide[3] - beide[2]) * Z, gj = mass(G[j]), drauf = (Math.max(0, Math.min(g[1], gj[1]) - Math.max(g[0], gj[0])) * Math.max(0, Math.min(g[3], gj[3]) - Math.max(g[2], gj[2]))) / ((g[1] - g[0]) * (g[3] - g[2])), hoehe = h > .95 && hj > .95 && Math.min(beide[1] - beide[0], beide[3] - beide[2]) * Z < .85, stuhl = gross < .85 && Math.min(h, hj) < .6 && Math.max(h, hj) < 1.3;
      if (A < .06 || eng < .16 || (z > .5 * rand && A < .5 * G[j].length * Z * Z) || (stuhl && z * Z > .2) || drauf > .75 || (hoehe && z * Z > .4 * Math.min(g[1] - g[0], g[3] - g[2]) * Z)) { for (const k of L) R[k] = j; G[j].push(...L); G[i] = null; tat = true; break; } } if (!tat) break; }
  for (let i = 0; i < G.length; i++) for (let j = 0; j < G.length; j++) { // Kleiderstangen und Regale zerfallen gern: Hohes in einer Flucht gehört zusammen
    if (i === j || !G[i] || !G[j]) continue; const a = mass(G[i]), b = mass(G[j]), ha = hoch(G[i]), hb = hoch(G[j]); if (Math.min(ha, hb) < .85 || Math.abs(ha - hb) > .4) continue; for (const q of [0, 2]) { const o = 2 - q, luecke = Math.max(a[q], b[q]) - Math.min(a[q + 1], b[q + 1]), quer = Math.min(a[o + 1], b[o + 1]) - Math.max(a[o], b[o]), tief = Math.max(a[o + 1], b[o + 1]) - Math.min(a[o], b[o]); if (luecke <= 3 && tief * Z < .8 && quer > .5 * Math.min(a[o + 1] - a[o], b[o + 1] - b[o])) { for (const k of G[j]) R[k] = i; G[i].push(...G[j]); G[j] = null; j = -1; break; } } }
  const klasse = new Uint8Array(n); for (let t = 0; t < netz.k.length; t++) for (let e = 0; e < 3; e++) if (netz.k[t]) klasse[netz.f[3 * t + e]] = netz.k[t]; const moebel = [], E2 = new Map(); for (const q of Q) { const z = zelle(q), i = R[z]; if (i >= 0 && G[i] && q[2] < Math.max(top[z], glatt[z]) + .12) (E2.get(i) ?? E2.set(i, []).get(i)).push(q); }
  G.forEach((L, i) => {
    if (!L || L.length * Z * Z < .07) return; const q = E2.get(i) ?? [], top_ = L.map((k) => glatt[k]), h85 = quantil(top_, .85), U = q.map((x) => x[0]), V = q.map((x) => x[1]); if (q.length < 25 || h85 < .2) return; let a = quantil(U, .015), b = quantil(U, .985), d = quantil(V, .015), e = quantil(V, .985); if (b - a < .15 || e - d < .15) return;
    const m = klasse, tisch = q.filter((x) => m[x[3]] === KLASSE.tisch).length / q.length, sitz = q.filter((x) => m[x[3]] === KLASSE.sitz).length / q.length; const nahe = moebel.length + 1; if (nahe > 60) return; for (const x of q) zu[x[3]] = nahe;
    // a–b ist die Vorderkante: die lange Seite, die weiter von der Wand weg ist; c liegt links davon
    const quer = b - a >= e - d, ecken = quer ? [[a, d], [b, d], [b, e]] : [[b, d], [b, e], [a, e]], rueck = quer ? [[b, e], [a, e], [a, d]] : [[a, e], [a, d], [b, d]], frei = (k) => { const x = her((k[0][0] + k[1][0]) / 2, (k[0][1] + k[1][1]) / 2); return wandweit(E, ...x); }, [A, C, D] = (frei(ecken) >= frei(rueck) ? ecken : rueck).map((x) => her(...x)), l = quer ? b - a : e - d, t = quer ? e - d : b - a;
    const h40 = quantil(top_, .4), art = benenne(l, t, h40 > .6 && h40 < .85 && l * t > .6 ? h40 : h85, tisch, sitz), h = art === "Bett" || /isch$/.test(art) ? h40 : h85; moebel.push({ art, a: A, b: C, c: D, l, t, hm: Math.round(h * 100) / 100, nr: nahe });
  });
  for (let l = 0; l < 2; l++) { const L = []; for (let t = 0; t < netz.k.length; t++) { const D = [0, 1, 2].map((e) => netz.f[3 * t + e]), a = D.map((i) => zu[i]).find((x) => x && x < 61); if (a) for (const i of D) { const h = netz.v[3 * i + 1] - r.boden; if (!zu[i] && h > .03 && h < .12) L.push([i, a]); } } for (const [i, a] of L) zu[i] = a; } // Füße: dicht am Boden wurde nicht gesucht
  return { moebel, zu, tuerblatt: blatt.length };
}
/** Ein Möbel als kleines, farbiges Netz im eigenen Maßsystem (Mitte, Vorderkante unten, Boden 0). Farben auf eine kleine Palette gebracht, weil Revit je Farbe ein Material braucht. */
export function alsStueck(netz, m, boden, grob = .03, farben = 6) {
  const g = zuschnitt(netz, (t) => netz.k[t] === m.nr, grob), n = g.v.length / 3, F = g.f.length / 3; if (F < 8 || n > 65000) return null; const u = [(m.b[0] - m.a[0]) / m.l, (m.b[1] - m.a[1]) / m.l], q = [-u[1], u[0]], mi = [(m.a[0] + m.c[0]) / 2, (m.a[1] + m.c[1]) / 2], v = new Int16Array(n * 3);
  for (let i = 0; i < n; i++) { const x = g.v[3 * i] - mi[0], y = -g.v[3 * i + 2] - mi[1]; v.set([(x * u[0] + y * u[1]) * 1000, (x * q[0] + y * q[1]) * 1000, (g.v[3 * i + 1] - boden < .065 ? 0 : g.v[3 * i + 1] - boden) * 1000].map(Math.round), 3 * i); }
  const D = Array.from({ length: F }, (_, t) => [0, 1, 2].map((e) => (g.c[3 * g.f[3 * t] + e] + g.c[3 * g.f[3 * t + 1] + e] + g.c[3 * g.f[3 * t + 2] + e]) / 3)), hell = D.map((d, i) => [d[0] + d[1] + d[2], i]).sort((a, b) => a[0] - b[0]); let P = Array.from({ length: farben }, (_, i) => [...D[hell[Math.floor(((i + .5) / farben) * F)][1]]]); const c = new Uint8Array(F);
  for (let l = 0; l < 8; l++) { const S = P.map(() => [0, 0, 0, 0]); D.forEach((d, i) => { let b = 0, w = 1e9; P.forEach((p, k) => { const x = (p[0] - d[0]) ** 2 + (p[1] - d[1]) ** 2 + (p[2] - d[2]) ** 2; if (x < w) { w = x; b = k; } }); c[i] = b; for (let e = 0; e < 3; e++) S[b][e] += d[e]; S[b][3]++; }); P = P.map((p, k) => (S[k][3] ? S[k].slice(0, 3).map((x) => x / S[k][3]) : p)); }
  return { v, f: Uint16Array.from(g.f), c, farben: P.map((p) => p.map(Math.round)) };
}
const b64 = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
export const packe = (s) => s && { v: b64(s.v), f: b64(s.f), c: b64(s.c), farben: s.farben };
export const base64 = b64;
/** Aus der Zuordnung je Ecke wird eine Nummer je Dreieck: 0 = Raum, 1–60 = Möbel, 255 = Türblatt. */
export const nummern = (netz, zu) => Uint8Array.from(netz.k, (_, t) => { const a = zu[netz.f[3 * t]]; return a && a === zu[netz.f[3 * t + 1]] && a === zu[netz.f[3 * t + 2]] ? a : 0; });
