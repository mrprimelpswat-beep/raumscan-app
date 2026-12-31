// Kamera und LiDAR zusammen: Der LiDAR kennt die Wandebene, das Kamerabild ist rund 15-mal feiner. Jede Kante von Tür und Fenster wird in
// vielen scharfen Bildern genau in der Wandebene gesucht. Nur was aus mehreren Blickwinkeln an derselben Stelle liegt, zählt.
import { kante } from "./lidar.js";
const DS = .002, REIHEN = 36, STUECKE = 6;
const median = (L) => { const S = [...L].sort((a, b) => a - b), n = S.length; return n ? (S[(n - 1) >> 1] + S[n >> 1]) / 2 : null; };
/** Punkt (Plan x, y, Welthöhe) im Bild: [u, v, Tiefe], u und v von 0 bis 1 */
export function imBild({ M, P }, x, y, z) {
  const a = x - M[12], b = z - M[13], c = -y - M[14], d = -(M[8] * a + M[9] * b + M[10] * c); if (d < .15) return null;
  return [((M[0] * a + M[1] * b + M[2] * c) * P[0] / d - P[2] + 1) / 2, (1 + P[3] - (M[4] * a + M[5] * b + M[6] * c) * P[1] / d) / 2, d];
}
/** Sammelt scharfe Bilder. Aus derselben Ecke in dieselbe Richtung reichen zwei. */
export class Bilder {
  constructor() { this.L = []; this.zellen = new Map(); }
  dazu(b) { const { M } = b, k = [M[12] / .4, M[13] / .5, M[14] / .4, Math.atan2(M[8], M[10]) / .35, Math.asin(Math.max(-1, Math.min(1, M[9]))) / .4].map(Math.round).join(), n = this.zellen.get(k) ?? 0; if (n > 1 || this.L.length > 139) return false; this.zellen.set(k, n + 1); this.L.push(b); return true; }
}
/** Kanten einer Öffnung in Wandkoordinaten: [Name, Stelle, von, bis, senkrecht?] */
const kanten = (o, l, h) => [o.von > .06 && ["von", o.von, o.unten, o.oben, 1], o.bis < l - .06 && ["bis", o.bis, o.unten, o.oben, 1], (!h || o.oben < h - .06) && ["oben", o.oben, o.von, o.bis, 0], o.art === "fenster" && ["unten", o.unten, o.von, o.bis, 0]].filter(Boolean);
/** m: Ergebnis aus vermiss(), bilder: Bilder, lade(id) → { w, h, g } mit Graustufen. Ändert m.oeff. */
export async function schaerfe(m, bilder, lade) {
  const A = []; m.oeff.forEach((o, nr) => { const e = kante(m.p, o.wand); for (const [name, wo, a, b, auf] of kanten(o, e.l, m.h)) { const frei = (name === "von" && o.sicht?.[0] === false) || (name === "bis" && o.sicht?.[1] === false), weit = frei ? .25 : .08; A.push({ o, nr, e, name, wo, a, b, auf, weit, frei, n: Math.round(weit / DS), F: [] }); } });
  const ort = (k, s, t) => { const u = k.auf ? k.wo + s : t, z = k.auf ? t : k.wo + s; return [k.e.a[0] + k.e.r[0] * u, k.e.a[1] + k.e.r[1] * u, m.boden + z]; };
  for (const b of bilder.L) {
    const sicht = A.filter((k) => { // mindestens die halbe Kante im Bild, nicht zu schräg, nah genug und nicht verdeckt
      const e = k.e, q = (b.M[12] - e.a[0]) * e.n[0] + (-b.M[14] - e.a[1]) * e.n[1], seite = k.name === "von" || k.name === "unten" ? -1 : 1; if (q < .3) return false; k.d = q; k.teile = []; k.fein = 0;
      for (let c = 0; c < STUECKE; c++) {
        const t = [.1, .9].map((f) => k.a + (k.b - k.a) * (.05 + .9 * (c + f) / STUECKE)), X = t.flatMap((v) => [-k.weit - .008, k.weit + .008].map((s) => imBild(b, ...ort(k, s, v)))); if (X.some((x) => !x || x[0] < .004 || x[0] > .996 || x[1] < .004 || x[1] > .996)) continue;
        const fein = Math.hypot((X[1][0] - X[0][0]) * b.w, (X[1][1] - X[0][1]) * b.h) / (2 * k.weit); if (fein < 260) continue; let gut = 0, zahl = 0; for (const s of k.frei ? [.2, .24] : [.06, .11]) for (const v of t) { const x = imBild(b, ...ort(k, seite * s, v)), T = x && b.T[Math.min(b.th - 1, Math.max(0, Math.floor(x[1] * b.th))) * b.tw + Math.min(b.tw - 1, Math.max(0, Math.floor(x[0] * b.tw)))]; if (T > 1) { zahl++; if (Math.abs(T / 1000 - x[2]) < .07) gut++; } }
        if (zahl > 1 && gut >= .6 * zahl) { k.teile.push(t); k.fein = Math.max(k.fein, fein); }
      } return k.teile.length > 2;
    }); if (!sicht.length) continue;
    const B = await lade(b.id).catch(() => null); if (!B) continue;
    const grau = (x) => { const u = x[0] * B.w - .5, v = x[1] * B.h - .5, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i > B.w - 2 || j > B.h - 2) return NaN; const p = u - i, q = v - j, k = j * B.w + i; return (B.g[k] * (1 - p) + B.g[k + 1] * p) * (1 - q) + (B.g[k + B.w] * (1 - p) + B.g[k + B.w + 1] * p) * q; };
    for (const k of sicht) {
      const n = k.n + 3, G = new Float64Array(2 * k.n + 1), Z = REIHEN / STUECKE; for (const [t0, t1] of k.teile) { const I = new Float64Array(2 * n + 1); for (let r = 0; r < Z; r++) for (let i = -n; i <= n; i++) I[i + n] += grau(imBild(b, ...ort(k, i * DS, t0 + (t1 - t0) * r / (Z - 1))) ?? [-1, -1]) / Z; for (let i = -k.n; i <= k.n; i++) G[i + k.n] += Math.abs(I[i + n + 2] - I[i + n - 2] + (I[i + n + 1] - I[i + n - 1])) / 2 / k.teile.length; }
      if (G.some(Number.isNaN)) continue; const e = k.e, S = G.map((_, i) => { let s = 0, w = 0; for (let q = -3; q <= 3; q++) if (G[i + q] !== undefined) { const f = Math.exp(-q * q / 4); s += G[i + q] * f; w += f; } return s / w; }), H = Float64Array.from(S, (v) => Math.min(1, v / 9)), quer = k.auf ? (b.M[12] - e.a[0]) * e.r[0] + (-b.M[14] - e.a[1]) * e.r[1] : b.M[13] - m.boden;
      k.F.push({ H, S, w: Math.min(1, k.fein / 800) * k.teile.length / STUECKE, tan: (quer - k.wo) / k.d });
    }
  }
  const spitze = (H, i) => { const a = H[i - 1] ?? 0, b = H[i], c = H[i + 1] ?? 0, d = a - 2 * b + c; return i + (d < -1e-9 ? Math.max(-.5, Math.min(.5, (a - c) / (2 * d))) : 0); };
  for (const k of A) {
    const erg = { name: k.name, bilder: k.F.length, gut: false }; ((k.o.kamera ??= {})[k.name] = erg); if (k.F.length < 4) { erg.grund = "wenig"; continue; } const W = k.F.map((f) => f.tan); if (Math.max(...W) - Math.min(...W) < .2) { erg.grund = "einseitig"; continue; }
    const N = 2 * k.n + 1, sw = k.F.reduce((s, f) => s + f.w, 0), Z = new Float64Array(N), aus = k.name === "von" || k.name === "unten" ? -1 : 1; for (const f of k.F) for (let i = 0; i < N; i++) { let v = 0; for (let q = -3; q <= 3; q++) v = Math.max(v, (f.H[i + q] ?? 0) * (1 - Math.abs(q) * .08)); Z[i] += v * f.w / sw; }
    // Kandidaten: Kanten, die viele Bilder an derselben Stelle zeigen. Wandert die Stelle mit dem Blickwinkel, liegt die Kante nicht in der Wand, sondern dahinter (Leibung, Rahmen, Raum hinter der Tür).
    const mx = Math.max(...Z), R = []; for (let i = 2; i < N - 2; i++) {
      if (Z[i] < Z[i - 1] || Z[i] <= Z[i + 1] || Z[i] < .3 || Z[i] < .45 * mx) continue; const L = k.F.flatMap((f) => { let b = -1; for (let j = Math.max(1, i - 6); j <= Math.min(N - 2, i + 6); j++) if (f.S[j] >= f.S[j - 1] && f.S[j] >= f.S[j + 1] && f.H[j] > .15 && (b < 0 || f.S[j] > f.S[b])) b = j; return b < 0 ? [] : [[f.tan, (spitze(f.S, b) - k.n) * DS]]; }); if (L.length < 4 || L.length < .6 * k.F.length) continue;
      const s = median(L.map((x) => x[1])), T = L.map((x) => x[0]), mt = T.reduce((a, b) => a + b) / T.length, ms = L.reduce((a, x) => a + x[1], 0) / L.length, vt = L.reduce((a, x) => a + (x[0] - mt) ** 2, 0), tief = L.reduce((a, x) => a + (x[0] - mt) * (x[1] - ms), 0) / vt, streu = 1.48 * median(L.map((x) => Math.abs(x[1] - s))); if (Math.max(...T) - Math.min(...T) < .2) continue; R.push({ i, s, tief, streu, z: Z[i] }); }
    const V = R.filter((x) => Math.abs(x.tief) < .03 && x.streu < .0055 && x.s * aus > (k.frei ? -.24 : -.035)).sort((a, b) => a.s * aus - b.s * aus); // Der LiDAR misst Öffnungen zu eng, darum von innen nach außen: die erste Kante ist die lichte Öffnung
    if (!V.length) { erg.grund = R.length ? "dahinter" : mx < .3 ? "blass" : "uneinig"; continue; } const b = V[0]; Object.assign(erg, { s: b.s, streu: b.streu, tief: b.tief, gut: true });
  }
  for (const o of m.oeff) { const K = o.kamera ?? {}; for (const n of ["von", "bis", "oben", "unten"]) if (K[n]?.gut) o[n] += K[n].s; if (o.art === "tuer") o.unten = 0; o.breite = o.bis - o.von; if (K.von?.gut && K.bis?.gut) { o.sicht = [true, true]; if (K.oben?.gut) o.scharf = true; } }
  return A.length ? A.filter((k) => k.o.kamera[k.name].gut).length / A.length : 1;
}
/** Das Bild, das eine Stelle der Wand am besten zeigt: ganz drauf, gerade davor, groß. */
export function besteSicht(m, wand, q, bilder) {
  const e = kante(m.p, wand), rand = .2, E = [[q.von - rand, q.unten - rand], [q.bis + rand, q.unten - rand], [q.bis + rand, q.oben + rand], [q.von - rand, q.oben + rand]]; let best = null;
  for (const b of bilder.L) { const X = E.map(([u, z]) => imBild(b, e.a[0] + e.r[0] * u, e.a[1] + e.r[1] * u, m.boden + z)); if (X.some((x) => !x)) continue; const drauf = X.filter((x) => x[0] > 0 && x[0] < 1 && x[1] > 0 && x[1] < 1).length, vorn = b.M[8] * e.n[0] - b.M[10] * e.n[1], gr = Math.abs(X.reduce((s, x, i) => { const y = X[(i + 1) % 4]; return s + x[0] * y[1] - y[0] * x[1]; }, 0)) / 2, w = drauf + 1.5 * vorn + Math.min(1, gr * 3); if (vorn > .3 && (!best || w > best.w)) best = { w, b }; }
  return best && { id: best.b.id, M: best.b.M, P: best.b.P };
}
/** Entzerrtes Wandbild von innen gesehen: gerade Linien, echter Maßstab. B: { w, h, d } mit RGBA. Ergebnis ImageData-Werte. */
export function entzerrt(m, wand, [u0, u1, z0, z1], b, B, W) {
  const e = kante(m.p, wand), H = Math.round(W * (z1 - z0) / (u1 - u0)), D = new Uint8ClampedArray(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const u = u1 - (i + .5) / W * (u1 - u0), z = z1 - (j + .5) / H * (z1 - z0), x = imBild(b, e.a[0] + e.r[0] * u, e.a[1] + e.r[1] * u, m.boden + z), q = 4 * (j * W + i); D[q + 3] = 255; if (!x || x[0] < 0 || x[1] < 0 || x[0] >= 1 || x[1] >= 1) { D[q] = D[q + 1] = D[q + 2] = 60; continue; } const p = 4 * (Math.floor(x[1] * B.h) * B.w + Math.floor(x[0] * B.w)); D[q] = B.d[p]; D[q + 1] = B.d[p + 1]; D[q + 2] = B.d[p + 2]; }
  return { w: W, h: H, d: D };
}
