// Messkern fürs iPad: Aus LiDAR-Tiefenbildern werden Wände, Höhe und Öffnungen. Jeder Durchgang wird für sich ausgewertet, erst der Vergleich entscheidet.
// Meter; Plan x = Welt x, Plan y = -Welt z, Höhe über dem Boden. Ecken laufen gegen den Uhrzeigersinn, innen liegt links.
import { Raumbild } from "./erkennen.js";
const ZELLE = .04, SPALTE = .1, WEIT = 4.8;
export const TOLERANZ = { laenge: (l) => Math.max(.015, l * .004), hoehe: .015, oeffnung: .05 };
const median = (L) => { if (!L.length) return null; const S = [...L].sort((a, b) => a - b), n = S.length; return (S[(n - 1) >> 1] + S[n >> 1]) / 2; };
const anteil = (L, q) => { const S = [...L].sort((a, b) => a - b); return S[Math.min(S.length - 1, Math.max(0, Math.round(q * (S.length - 1))))]; };
export const kante = (p, i) => { const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9, r = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return { a, b, l, r, n: [-r[1], r[0]] }; };
const drin = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };

/** Kamera aus ARKit: K = [fx, fy, cx, cy] in Bildpunkten des Bildes w × h. Ergebnis P = [P0, P5, P8, P9] wie bei einer Projektionsmatrix. */
export const projektion = (K, w, h) => [(2 * K[0]) / w, (2 * K[1]) / h, 1 - (2 * K[2]) / w, (2 * K[3]) / h - 1];
/** Kameralage so drehen, dass das Bild aufrecht steht. k = Vierteldrehungen; der alte Bildpunkt zum neuen (x, y) ist (1 - y, x) je Drehung. */
export function aufrecht(M, P) {
  let m = [...M], q = [...P], k = 0; while (k < 3 && !(m[5] >= Math.max(m[1], -m[1], -m[5]) - 1e-9)) { m = [-m[4], -m[5], -m[6], 0, m[0], m[1], m[2], 0, ...m.slice(8)]; q = [q[1], q[0], -q[3], q[2]]; k++; } return { M: m, P: q, k };
}

/** Ein Durchgang durch einen Raum: sammelt Tiefenbilder und wertet sie allein aus. */
export class Durchgang {
  constructor() { this.raum = new Raumbild(); this.teile = []; this.n = 0; this.weg = 0; this.o = null; this.tag = Date.now(); }
  /** T: Tiefen in Millimetern (0 = kein Echo bis 5 m, 1 = unsicher), Bild w × h, M: Kameralage (16, spaltenweise), P aus projektion() */
  dazu(T, w, h, M, P) {
    const a = aufrecht(M, P), lies = (x, y) => { for (let i = 0; i < a.k; i++) [x, y] = [1 - y, x]; const v = T[Math.min(h - 1, Math.floor(y * h)) * w + Math.min(w - 1, Math.floor(x * w))] / 1000; return v < WEIT ? v : 0; };
    this.raum.dazu(lies, a.M, [a.P[0], 0, 0, 0, 0, a.P[1], 0, 0, a.P[2], a.P[3]]);
    const Q = new Float32Array(w * h * 3), X = [], o = [M[12], -M[14], M[13]]; let n = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let d = T[j * w + i] / 1000; const leer = d === 0 && i % 2 === j % 2; if (leer) d = WEIT; else if (!(d > .25 && d < WEIT)) continue; const x = ((2 * (i + .5)) / w - 1 + P[2]) * d / P[0], y = (1 - (2 * (j + .5)) / h + P[3]) * d / P[1]; Q[n++] = M[0] * x + M[4] * y - M[8] * d + M[12]; Q[n++] = -(M[2] * x + M[6] * y - M[10] * d + M[14]); Q[n++] = M[1] * x + M[5] * y - M[9] * d + M[13]; if (leer) { n -= 3; X.push(Q[n], Q[n + 1], Q[n + 2]); } }
    this.teile.push({ o, q: Q.slice(0, n), leer: Float32Array.from(X) }); this.n++; if (this.o) this.weg += Math.min(.5, Math.hypot(o[0] - this.o[0], o[1] - this.o[1])); this.o = o;
  }
  jeder(f, art = "q") { for (const s of this.teile) { const q = s[art]; for (let i = 0; i < q.length; i += 3) f(q[i], q[i + 1], q[i + 2], s.o); } }
  /** Höhe einer waagerechten Fläche nahe z: Mittelwert vieler kleiner Felder, dazu wie uneben sie ist */
  flaeche(p, z, weit) {
    const H = new Map(); this.jeder((x, y, h) => { if (Math.abs(h - z) < weit) { const k = Math.round((h - z) * 100); H.set(k, (H.get(k) ?? 0) + 1); } }); let b = 0, m = 0; for (const k of H.keys()) { const s = (H.get(k - 1) ?? 0) + H.get(k) + (H.get(k + 1) ?? 0); if (s > m) { m = s; b = k; } } if (m < 60) return null;
    const F = new Map(), mitte = z + b / 100; this.jeder((x, y, h) => { if (Math.abs(h - mitte) < .06 && drin(p, x, y)) { const k = Math.floor(x / .3) + "/" + Math.floor(y / .3); (F.get(k) ?? F.set(k, []).get(k)).push(h); } });
    const W = [...F.values()].filter((L) => L.length > 7).map(median); return W.length < 4 ? null : { z: median(W), uneben: anteil(W, .9) - anteil(W, .1), felder: W.length };
  }
  /** Umriss von selbst finden. boden: Welthöhe des Bodens, wenn AR sie schon kennt. */
  umriss(boden) { return this.raum.umriss(boden); }
  /** Alles genau nachmessen. p: grobe Ecken, boden: Welthöhe, decke: Höhe über dem Boden oder null */
  vermiss(p, boden, decke) {
    p = p.map((q) => [q[0], q[1]]); const bo = this.flaeche(p, boden, .15), b0 = bo?.z ?? boden, de = decke ? this.flaeche(p, boden + decke, .2) : null, h = de ? de.z - b0 : decke; let w = [];
    for (let lauf = 0; lauf < 3; lauf++) { w = this.waende(p, b0, h ?? 2.2, lauf ? .09 : .14); p = schnitt(p, w); }
    const O = this.oeffnungen(p, b0, h ?? 2.4); return { p, h: h ?? null, boden: b0, bodenGut: !!bo, deckeGut: !!de, uneben: { boden: bo?.uneben ?? null, decke: de?.uneben ?? null }, waende: w.map((e, i) => ({ ...e, ...O[i] })), oeff: O.flatMap((e, i) => e.oeff.map((x) => ({ ...x, wand: i }))) };
  }
  waende(p, boden, h, weit) { // je 10-cm-Spalte die hinterste deutliche Fläche, dann eine Gerade durch die Spalten
    const E = p.map((_, i) => kante(p, i)), B = Math.round(weit / .005), S = E.map((e) => new Map());
    this.jeder((x, y, z) => { const H = z - boden; if (H < .12 || H > h - .08) return; for (let i = 0; i < E.length; i++) { const e = E[i], dx = x - e.a[0], dy = y - e.a[1], d = dx * e.n[0] + dy * e.n[1]; if (d > weit || d < -weit) continue; const u = dx * e.r[0] + dy * e.r[1], rand = Math.min(.12, e.l * .2); if (u < rand || u > e.l - rand) continue; const k = Math.floor(u / SPALTE); (S[i].get(k) ?? S[i].set(k, []).get(k)).push(d); } });
    return E.map((e, i) => {
      const sp = []; for (const [k, L] of S[i]) { if (L.length < 12) continue; const H = new Float32Array(2 * B + 1); for (const d of L) H[Math.round(d / .005) + B]++; const G = H.map((_, j) => { let s = 0; for (let q = -4; q <= 4; q++) s += (H[j + q] ?? 0) * Math.exp((-q * q) / 5); return s; }), m = Math.max(...G); let j = 0; while (j < G.length && !(G[j] > .35 * m && G[j] >= (G[j - 1] ?? 0) && G[j] >= (G[j + 1] ?? 0))) j++; let v = (j - B) * .005; for (let q = 0; q < 2; q++) { const N = L.filter((d) => Math.abs(d - v) < .018); if (N.length) v = N.reduce((a, b) => a + b) / N.length; } sp.push([(k + .5) * SPALTE, v, Math.min(60, L.length)]); }
      if (sp.length < Math.max(2, Math.min(3, e.l / .3))) return { a: 0, b: 0, spalten: sp.length, streu: null, belegt: 0 };
      const ve = versatz(sp, e.l), voll = sp.length; if (ve) { const L = sp.filter((s) => (s[0] < ve.u) === (ve.u > e.l / 2)); sp.length = 0; sp.push(...L); }
      const von = Math.min(...sp.map((s) => s[0])), bis = Math.max(...sp.map((s) => s[0])), schraeg = bis - von > .9; let a = median(sp.map((s) => s[1])), b = 0;
      for (let q = 0; q < 12; q++) { let s0 = 0, s1 = 0, s2 = 0, t0 = 0, t1 = 0; for (const [u, v, g] of sp) { const r = Math.abs(v - a - b * u), w = g * (r < .006 ? 1 : .006 / r) * (r > .04 ? 0 : 1); s0 += w; s1 += w * u; s2 += w * u * u; t0 += w * v; t1 += w * v * u; } if (!s0) break; const D = s0 * s2 - s1 * s1; if (schraeg && D > 1e-9) { b = Math.max(-.05, Math.min(.05, (s0 * t1 - s1 * t0) / D)); a = (t0 - b * s1) / s0; } else { b = 0; a = t0 / s0; } }
      const R = sp.map(([u, v]) => Math.abs(v - a - b * u)); return { a, b, spalten: sp.length, streu: median(R) * 1.48, belegt: (R.filter((r) => r < .02).length + voll - sp.length) * SPALTE / e.l, versatz: ve };
    });
  }
  oeffnungen(p, boden, h) { // Wo gehen Messstrahlen durch die Wandebene hindurch, wo enden sie an ihr, wo war nie einer?
    const E = p.map((_, i) => kante(p, i)), nh = Math.ceil(h / ZELLE), G = E.map((e) => { const nu = Math.ceil(e.l / ZELLE); return { nu, fest: new Uint16Array(nu * nh), durch: new Uint16Array(nu * nh), vor: new Uint16Array(nu * nh), leer: new Uint16Array(nu * nh) }; });
    const zaehle = (ohne) => (x, y, z, o) => {
      let f = 1e9, wi = -1, art = 0; for (let i = 0; i < E.length; i++) { const e = E[i], dO = (o[0] - e.a[0]) * e.n[0] + (o[1] - e.a[1]) * e.n[1]; if (dO < .15) continue; const dQ = (x - e.a[0]) * e.n[0] + (y - e.a[1]) * e.n[1]; if (dQ >= dO) continue; const t = dO / (dO - dQ); if (t >= f || t > 6) continue; const u = (o[0] + (x - o[0]) * t - e.a[0]) * e.r[0] + (o[1] + (y - o[1]) * t - e.a[1]) * e.r[1]; if (u < 0 || u >= e.l) continue; f = t; wi = i; art = ohne ? (t < .85 ? 4 : 3) : dQ < -.09 ? 1 : Math.abs(dQ) < .05 ? 0 : dQ > 0 ? 2 : 3; }
      if (wi < 0 || art === 3) return; const e = E[wi], H = o[2] + (z - o[2]) * f - boden; if (H < 0 || H >= h) return; const u = (o[0] + (x - o[0]) * f - e.a[0]) * e.r[0] + (o[1] + (y - o[1]) * f - e.a[1]) * e.r[1], g = G[wi], c = Math.floor(H / ZELLE) * g.nu + Math.min(g.nu - 1, Math.floor(u / ZELLE)), L = art === 0 ? g.fest : art === 1 ? g.durch : art === 4 ? g.leer : g.vor; if (L[c] < 65000) L[c]++;
    }; this.jeder(zaehle(false)); this.jeder(zaehle(true), "leer");
    return G.map((g, i) => {
      const e = E[i], N = g.nu * nh, Z = new Uint8Array(N); let gesehen = 0; for (let c = 0; c < N; c++) { const offen = g.durch[c] + 2 * g.leer[c], s = g.fest[c] + offen; Z[c] = s > 1 ? (offen > .5 * s ? 2 : 1) : g.vor[c] > 1 ? 3 : 0; if (Z[c]) gesehen++; }
      const teile = (art) => { const T = [], da = new Uint8Array(N); for (let c = 0; c < N; c++) { if (Z[c] !== art || da[c]) continue; const st = [c], L = []; da[c] = 1; while (st.length) { const k = st.pop(); L.push(k); const x = k % g.nu, y = (k / g.nu) | 0; for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (a >= 0 && b >= 0 && a < g.nu && b < nh) { const q = b * g.nu + a; if (Z[q] === art && !da[q]) { da[q] = 1; st.push(q); } } } T.push(L); } return T; };
      const oeff = [], luecken = [], kasten = (L) => { const sp = new Map(), ze = new Map(); for (const c of L) { const x = c % g.nu, y = (c / g.nu) | 0; sp.set(x, (sp.get(x) ?? 0) + 1); ze.set(y, (ze.get(y) ?? 0) + 1); } const mS = Math.max(...sp.values()) * .5, mZ = Math.max(...ze.values()) * .5, X = [...sp].filter(([, n]) => n >= mS).map(([x]) => x), Y = [...ze].filter(([, n]) => n >= mZ).map(([y]) => y); return [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)]; };
      const quote = (x, y) => { if (x < 0 || y < 0 || x >= g.nu || y >= nh) return null; const c = y * g.nu + x, offen = g.durch[c] + 2 * g.leer[c], s = g.fest[c] + offen; return s > 1 ? offen / s : null; };
      // Kante auf Bruchteile einer Zelle: Übergang von „durch“ zu „fest“, quer über die ganze Öffnung gemittelt
      const rand = (von, richt, lies, a, b) => { let s = 0, n = 0; for (let k = -3; k <= 3; k++) { const L = []; for (let q = a; q <= b; q++) { const v = lies(von + richt * k, q); if (v !== null) L.push(v); } if (L.length < 3) { if (k > 0) break; s += k <= 0 ? 1 : 0; n++; continue; } s += L.reduce((x, y) => x + y) / L.length; n++; } return { w: s - 4 + .5, gut: n > 5 }; };
      for (const L of teile(2)) {
        if (L.length < 40) continue; const [x0, x1, y0, y1] = kasten(L); if ((x1 - x0 + 1) * ZELLE < .3 || (y1 - y0 + 1) * ZELLE < .3) continue; const dy = Math.max(1, Math.round((y1 - y0) * .15)), dx = Math.max(1, Math.round((x1 - x0) * .15));
        const re = rand(x1, 1, (k, q) => quote(k, q), y0 + dy, y1 - dy), li = rand(x0, -1, (k, q) => quote(k, q), y0 + dy, y1 - dy), ob = rand(y1, 1, (k, q) => quote(q, k), x0 + dx, x1 - dx), un = rand(y0, -1, (k, q) => quote(q, k), x0 + dx, x1 - dx);
        const u0 = Math.max(0, (x0 + .5 - li.w) * ZELLE), u1 = Math.min(e.l, (x1 + .5 + re.w) * ZELLE), o_ = Math.min(h, (y1 + .5 + ob.w) * ZELLE), u_ = Math.max(0, (y0 + .5 - un.w) * ZELLE), tuer = u_ < .2; if (tuer && o_ < 1.6) continue; // niedrige Nische, keine Tür
        // Neben einer echten Kante ist Wand zu sehen. Fehlt sie (offenes Türblatt, Schrank), ist die Kante nur geraten.
        const wandDa = (x, r) => { let s = 0, n = 0; for (let y = y0 + dy; y <= y1 - dy; y++) { n++; for (let k = 1; k <= 4; k++) { const q = x + r * k; if (q >= 0 && q < g.nu && Z[y * g.nu + q] === 1) { s++; break; } } } return s / Math.max(1, n); }, sicht = [u0 < .05 || wandDa(x0, -1) > .6, u1 > e.l - .05 || wandDa(x1, 1) > .6];
        oeff.push({ sicht, art: tuer ? "tuer" : "fenster", von: u0, bis: u1, breite: u1 - u0, unten: tuer ? 0 : u_, oben: o_, scharf: sicht[0] && sicht[1] && li.gut && re.gut && (ob.gut || o_ > h - .1), rand: u0 < .05 || u1 > e.l - .05, echo: L.reduce((s, c) => s + (g.durch[c] > 0 ? 1 : 0), 0) / L.length });
      }
      for (const L of teile(0)) { if (L.length * ZELLE * ZELLE < .2) continue; const [x0, x1, y0, y1] = kasten(L); if ((x1 - x0 + 1) * ZELLE < .3 || (y1 - y0 + 1) * ZELLE < .3) continue; luecken.push({ von: x0 * ZELLE, bis: (x1 + 1) * ZELLE, unten: y0 * ZELLE, oben: (y1 + 1) * ZELLE }); }
      return { deckung: gesehen / N, oeff, luecken };
    });
  }
  /** Reicht dieser Durchgang? Liste der Dinge, die noch fehlen, sonst leer. */
  fehlt(m) {
    const L = []; if (this.n < 40) L.push("Noch zu wenig gesehen."); if (this.weg < 1.2) L.push("Geh beim Scannen durch den Raum, nicht nur drehen."); if (!m) return L;
    if (!m.bodenGut) L.push("Der Boden fehlt."); if (m.h && !m.deckeGut) L.push("Die Decke fehlt.");
    m.waende.forEach((w, i) => { const l = kante(m.p, i).l; if (w.streu === null || (l > .5 && w.belegt < .3)) L.push(`Wand ${i + 1} ist kaum gemessen.`); else if (w.deckung < .7) L.push(`Von Wand ${i + 1} fehlen ${Math.round((1 - w.deckung) * 100)} %.`); else if (w.streu > .02) L.push(`Wand ${i + 1} ist unruhig gemessen.`); }); return L;
  }
}
/** Zwei Stufen statt einer Geraden? Beide Seiten müssen mindestens 30 cm lang und in sich ruhig sein. */
function versatz(sp, l) {
  const S = [...sp].sort((a, b) => a[0] - b[0]), rest = (L, m) => median(L.map((s) => Math.abs(s[1] - m))); let best = null; if (S.length < 8) return null;
  for (let k = 3; k <= S.length - 3; k++) { const A = S.slice(0, k), B = S.slice(k), a = median(A.map((s) => s[1])), b = median(B.map((s) => s[1])), f = A.reduce((x, s) => x + Math.min(.03, Math.abs(s[1] - a)), 0) + B.reduce((x, s) => x + Math.min(.03, Math.abs(s[1] - b)), 0); if (!best || f < best.f) best = { f, u: (S[k - 1][0] + S[k][0]) / 2, d: b - a, ra: rest(A, a), rb: rest(B, b), a, b }; }
  let gerade = Infinity; for (let i = 0; i < S.length; i += 2) for (let j = i + 4; j < S.length; j += 2) { const m = (S[j][1] - S[i][1]) / (S[j][0] - S[i][0]); if (Math.abs(m) > .03) continue; const f = S.reduce((x, s) => x + Math.min(.03, Math.abs(s[1] - S[i][1] - m * (s[0] - S[i][0]))), 0); if (f < gerade) gerade = f; } // auch eine schräge Wand ist eine Gerade
  return Math.abs(best.d) > .025 && best.ra < .012 && best.rb < .012 && best.f < .6 * gerade && best.u > .3 && best.u < l - .3 ? { u: best.u, d: best.d } : null;
}
/** Absatz in der Wand als zwei Ecken eintragen. */
export function mitVersatz(p, i, { u, d }) { const e = kante(p, i), lang = u > e.l / 2, n = p.length, q = p.map((x) => [...x]), a = [e.a[0] + e.r[0] * u, e.a[1] + e.r[1] * u], b = [a[0] + e.n[0] * d * (lang ? 1 : -1), a[1] + e.n[1] * d * (lang ? 1 : -1)]; if (lang) { q[(i + 1) % n] = [e.b[0] + e.n[0] * d, e.b[1] + e.n[1] * d]; q.splice(i + 1, 0, a, b); } else { q[i] = [e.a[0] - e.n[0] * d, e.a[1] - e.n[1] * d]; q.splice(i + 1, 0, b, a); } return q; }
/** Neue Ecken aus den nachgemessenen Geraden. Liegen zwei Wände fast in einer Flucht, bleibt die Ecke auf ihrer Stelle. */
function schnitt(p, w) {
  const G = p.map((_, i) => { const e = kante(p, i), { a, b } = w[i]; return { q: [e.a[0] + e.n[0] * a, e.a[1] + e.n[1] * a], r: [e.r[0] + e.n[0] * b, e.r[1] + e.n[1] * b], n: e.n }; });
  return p.map((q, i) => { const A = G[(i + p.length - 1) % p.length], B = G[i], x = A.r[0] * B.r[1] - A.r[1] * B.r[0]; if (Math.abs(x) < .35) { const m = [A, B].map((g) => (g.q[0] - q[0]) * g.n[0] + (g.q[1] - q[1]) * g.n[1]); return [q[0] + B.n[0] * (m[0] + m[1]) / 2, q[1] + B.n[1] * (m[0] + m[1]) / 2]; } const t = ((B.q[0] - A.q[0]) * B.r[1] - (B.q[1] - A.q[1]) * B.r[0]) / x; return [A.q[0] + A.r[0] * t, A.q[1] + A.r[1] * t]; });
}
/** B auf A legen (drehen und schieben), Rückgabe: Ecken von B in der Reihenfolge von A und die größte Abweichung */
export function deckungsgleich(A, B) {
  if (A.length !== B.length) return null; const n = A.length; let best = null;
  for (let v = 0; v < n; v++) { const C = A.map((_, i) => B[(i + v) % n]), ma = [0, 1].map((k) => A.reduce((s, q) => s + q[k], 0) / n), mb = [0, 1].map((k) => C.reduce((s, q) => s + q[k], 0) / n); let c = 0, s = 0; A.forEach((a, i) => { const x = [C[i][0] - mb[0], C[i][1] - mb[1]], y = [a[0] - ma[0], a[1] - ma[1]]; c += x[0] * y[0] + x[1] * y[1]; s += x[0] * y[1] - x[1] * y[0]; }); const w = Math.atan2(s, c); if (Math.abs(w) > .35) continue; const cw = Math.cos(w), sw = Math.sin(w), D = C.map((q) => { const x = q[0] - mb[0], y = q[1] - mb[1]; return [ma[0] + x * cw - y * sw, ma[1] + x * sw + y * cw]; }), ab = Math.max(...A.map((a, i) => Math.hypot(a[0] - D[i][0], a[1] - D[i][1]))); if (!best || ab < best.ab) best = { v, p: D, ab, w, schub: [mb[0] - ma[0], mb[1] - ma[1]] }; }
  return best && best.ab < .5 ? best : null;
}
/** Zwei Durchgänge vergleichen. gut nur, wenn jede Wand, die Höhe und jede Öffnung übereinstimmen. */
export function vergleiche(A, B) {
  const d = deckungsgleich(A.p, B.p); if (!d) return { gut: false, form: false, zeilen: [], gruende: [A.p.length === B.p.length ? "Die Form des Raums weicht ab." : `Einmal ${A.p.length} Ecken, einmal ${B.p.length} Ecken.`] };
  const n = A.p.length, zeilen = [], gruende = [], dazu = (name, a, b, tol, extra) => { const ab = Math.abs(a - b), gut = ab <= tol; zeilen.push({ name, a, b, ab, tol, gut, ...extra }); if (!gut) gruende.push(`${name}: ${String(Math.round(ab * 1000) / 10).replace(".", ",")} cm Unterschied.`); };
  for (let i = 0; i < n; i++) { const a = kante(A.p, i).l, b = kante(B.p, (i + d.v) % n).l; dazu(`Wand ${i + 1}`, a, b, TOLERANZ.laenge(a), { wand: i }); }
  const stufen = []; for (let i = 0; i < n; i++) { const a = A.waende[i].versatz, b = B.waende[(i + d.v) % n].versatz; if (!a && !b) continue; if (a && b && Math.abs(a.d - b.d) < .015 && Math.abs(a.u - b.u) < .25) stufen.push({ wand: i, u: (a.u + b.u) / 2, d: (a.d + b.d) / 2 }); else gruende.push(`Wand ${i + 1} springt nur in einem Durchgang um ${Math.round(Math.abs((a ?? b).d) * 1000) / 10} cm.`.replace(/(\d)\.(\d)/, "$1,$2")); }
  if (A.h && B.h) dazu("Raumhöhe", A.h, B.h, TOLERANZ.hoehe, { hoehe: true }); const frei = new Set(B.oeff.map((_, k) => k)), paare = [], einmal = [];
  A.oeff.forEach((x, k) => { const wb = (x.wand + d.v) % n; let j = -1; for (const q of frei) { const y = B.oeff[q]; if (y.wand === wb && Math.min(x.bis, y.bis) - Math.max(x.von, y.von) > .5 * Math.min(x.breite, y.breite) && (j < 0 || Math.abs(y.von - x.von) < Math.abs(B.oeff[j].von - x.von))) j = q; } const name = `${x.art === "tuer" ? "Tür" : "Fenster"} in Wand ${x.wand + 1}`; if (j < 0) { einmal.push(x); gruende.push(`${name} wurde nur einmal gesehen.`); zeilen.push({ name, a: x.breite, b: null, gut: false, wand: x.wand }); return; } frei.delete(j); const y = B.oeff[j]; paare.push([k, j]); if (x.art !== y.art) gruende.push(`${name} war einmal Tür, einmal Fenster.`); ["Linke", "Rechte"].forEach((s, q) => { if (x.sicht && y.sicht && x.sicht[q] !== y.sicht[q]) gruende.push(`${s} Kante von ${name} war in einem Durchgang verdeckt.`); }); dazu(name, x.breite, y.breite, TOLERANZ.oeffnung, { wand: x.wand, nr: paare.length - 1 }); dazu(`${name}, Lage`, x.von, y.von, TOLERANZ.oeffnung, { wand: x.wand, leise: true, nr: paare.length - 1 }); dazu(`${name}, Oberkante`, x.oben, y.oben, TOLERANZ.oeffnung, { wand: x.wand, leise: true, nr: paare.length - 1 }); if (x.art === "fenster" && y.art === "fenster") dazu(`${name}, Brüstung`, x.unten, y.unten, TOLERANZ.oeffnung, { wand: x.wand, leise: true, nr: paare.length - 1 }); });
  for (const q of frei) { const y = B.oeff[q], w = (y.wand - d.v + n) % n; einmal.push({ ...y, wand: w }); gruende.push(`${y.art === "tuer" ? "Tür" : "Fenster"} in Wand ${w + 1} wurde nur einmal gesehen.`); zeilen.push({ name: `${y.art === "tuer" ? "Tür" : "Fenster"} in Wand ${w + 1}`, a: null, b: y.breite, gut: false, wand: w }); }
  return { gut: !gruende.length, form: true, zeilen, gruende, stufen, v: d.v, p: d.p, paare, einmal, drift: Math.hypot(...d.schub) };
}
/** Aus allen Durchgängen das Ergebnis: Das beste übereinstimmende Paar zählt, ein einzelner Ausreißer wird verworfen. */
export function ergebnis(M) {
  let best = null; for (let i = 0; i < M.length; i++) for (let j = i + 1; j < M.length; j++) { const v = vergleiche(M[i], M[j]), s = v.zeilen.reduce((a, z) => a + (z.b == null || z.a == null ? 5 : z.ab / z.tol), 0) + (v.form ? 0 : 1e3) + v.gruende.length * 10; if (!best || s < best.s) best = { s, i, j, v }; }
  if (!best) return null; const { v, i, j } = best, A = M[i], B = M[j]; if (!v.form) return { ...best, raum: null };
  const n = A.p.length, m = (a, b) => (a + b) / 2, p = A.p.map((q, k) => [m(q[0], v.p[k][0]), m(q[1], v.p[k][1])]);
  const oeff = v.paare.map(([a, b]) => { const x = A.oeff[a], y = B.oeff[b], sx = x.sicht ?? [1, 1], sy = y.sicht ?? [1, 1], nimm = (q, k) => (sx[q] && !sy[q] ? x[k] : sy[q] && !sx[q] ? y[k] : m(x[k], y[k])), von = nimm(0, "von"), bis = nimm(1, "bis"); return { art: x.art, wand: x.wand, von, bis, breite: bis - von, unten: m(x.unten, y.unten), oben: m(x.oben, y.oben), rand: x.rand || y.rand, echo: m(x.echo, y.echo), scharf: x.scharf && y.scharf }; });
  const luecken = A.waende.flatMap((w, k) => w.luecken.filter((a) => B.waende[(k + v.v) % n].luecken.some((b) => Math.min(a.bis, b.bis) - Math.max(a.von, b.von) > .15 && Math.min(a.oben, b.oben) - Math.max(a.unten, b.unten) > .15)).map((x) => ({ ...x, wand: k })));
  const fragen = [...luecken.map((x) => ({ ...x, art: "luecke" })), ...oeff.flatMap((x, k) => (x.echo < .25 || x.rand || !x.scharf ? [{ art: "oeffnung", nr: k, wand: x.wand, von: x.von, bis: x.bis, unten: x.unten, oben: x.oben, grund: x.rand ? "ecke" : x.echo < .25 ? "echo" : "unscharf" }] : []))];
  return { ...best, fragen, einmal: v.einmal.map((o) => ({ ...o })), raum: { p, stufen: v.stufen, h: A.h && B.h ? m(A.h, B.h) : A.h ?? B.h, boden: m(A.boden, B.boden), oeff, luecken } };
}
/** Ein gemessenes Kontrollmaß gegen den Scan. */
export const kontrolle = (ist, scan) => { const ab = ist - scan, tol = Math.max(.02, scan * .006); return { ab, tol, gut: Math.abs(ab) <= tol }; };
/** Raum im Format des Revit-Assistenten. m: Ergebnis aus vermiss() oder ergebnis().raum */
export function alsRaum(m, name) {
  const z = (v) => Math.round(v * 1e4) / 1e4; return { name, lidar: true, gelb: 0, h: z(m.h ?? 2.5), hs: m.h ? z(m.h) : null, p: m.p.map((q) => [z(q[0]), z(q[1]), 0]), mess: {}, moebel: [],
    oeff: m.oeff.map((o) => { const e = kante(m.p, o.wand), pt = (t) => [z(e.a[0] + e.r[0] * t), z(e.a[1] + e.r[1] * t), 0]; return { art: o.art, k: o.wand, a: pt(o.von), b: pt(o.bis), br: Math.round(o.breite * 200) / 200, hoch: Math.round((o.oben - o.unten) * 200) / 200, ...(o.art === "fenster" && { bruestung: Math.round(o.unten * 200) / 200 }) }; }) };
}
