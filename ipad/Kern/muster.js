// Oberflächen für die Materialerkennung: von jeder Wand und vom Boden ein gerade gerücktes Foto einer freien Stelle in bekannter Größe.
// Frei heißt: Der LiDAR misst dort überall genau die Wand. So kommt kein Möbel und kein Vorhang ins Bild.
import { kante } from "./lidar.js";
import { imBild } from "./kanten.js";
const PX = 448, drin = (p, x, y) => { let d = false; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) d = !d; }); return d; };
/** Stellen in Weltmaß: o Mitte, u nach rechts, v nach oben (Boden: v quer zur längsten Wand), n zur Kamera hin */
function stellen(m) {
  const L = [], E = m.p.map((_, i) => kante(m.p, i)), h = m.h ?? 2.4; E.forEach((e, i) => { if (e.l < .5) return; const K = [];
    for (const s of [1.2, .8, .5]) for (let u = s / 2 + .03; u <= e.l - s / 2 - .03; u += .2) for (let z = s / 2 + .1; z <= h - s / 2 - .05; z += .25) if (!m.oeff.some((o) => o.wand === i && o.von < u + s / 2 + .1 && o.bis > u - s / 2 - .1 && o.unten < z + s / 2 + .1 && o.oben > z - s / 2 - .1)) K.push({ s, o: [e.a[0] + e.r[0] * u, e.a[1] + e.r[1] * u, m.boden + z] });
    L.push({ wo: "w" + i, u: [-e.r[0], -e.r[1], 0], v: [0, 0, 1], n: [-e.n[0], -e.n[1], 0], K }); });
  const g = E.reduce((a, b) => (b.l > a.l ? b : a)), X = m.p.map((q) => q[0]), Y = m.p.map((q) => q[1]), K = [], u = [g.r[0], g.r[1], 0], v = [-g.r[1], g.r[0], 0];
  for (const s of [1.2, .8, .5]) for (let x = Math.min(...X); x < Math.max(...X); x += .2) for (let y = Math.min(...Y); y < Math.max(...Y); y += .2) if ([-1, 1].every((a) => [-1, 1].every((b) => drin(m.p, x + (u[0] * a + v[0] * b) * s / 2, y + (u[1] * a + v[1] * b) * s / 2)))) K.push({ s, o: [x, y, m.boden] });
  L.push({ wo: "boden", u, v, n: [0, 0, 1], K }); return L;
}
/** lade(id) → { w, h, d } RGBA. Gibt [{ wo, s, w, d (RGBA), farbe }] zurück. */
export async function muster(m, bilder, lade, um = null) {
  const aus = [], offen = new Map(); for (const F of stellen(m)) { let best = null;
    for (const b of bilder.L) { const c = [b.M[12], -b.M[14], b.M[13]]; for (const k of F.K) {
      const a = [c[0] - k.o[0], c[1] - k.o[1], c[2] - k.o[2]], l = Math.hypot(...a), vorn = Math.abs(a[0] * F.n[0] + a[1] * F.n[1] + a[2] * F.n[2]) / l; if (vorn < .45 || l > 3.5 || l < .5) continue; const w = Math.min(1.2, k.s * 1.1) + vorn + Math.min(1, b.w * b.P[0] / 2 / l * k.s / PX) - l * .08; if (best && w <= best.w) continue;
      let gut = true; for (let i = 0; i < 25 && gut; i++) { const p = (i % 5 - 2) / 4 * k.s, q = ((i / 5 | 0) - 2) / 4 * k.s, x = imBild(b, ...[0, 1, 2].map((j) => k.o[j] + F.u[j] * p + F.v[j] * q)); if (!x || x[0] < .01 || x[0] > .99 || x[1] < .01 || x[1] > .99) { gut = false; break; } const t = b.T[Math.min(b.th - 1, x[1] * b.th | 0) * b.tw + Math.min(b.tw - 1, x[0] * b.tw | 0)]; if (t > 1 ? Math.abs(t / 1000 - x[2]) > .035 + .015 * x[2] : i % 6 === 0 && F.wo !== "boden") gut = false; } if (gut) best = { w, b, k }; } }
    if (best) (offen.get(best.b.id) ?? offen.set(best.b.id, []).get(best.b.id)).push({ F, ...best }); }
  for (const [id, L] of offen) { const B = await lade(id).catch(() => null); if (!B) continue; for (const { F, b, k } of L) {
    const D = new Uint8ClampedArray(PX * PX * 4), rgb = new Uint8Array(PX * PX * 3); for (let j = 0; j < PX; j++) for (let i = 0; i < PX; i++) { const p = ((i + .5) / PX - .5) * k.s, q = (.5 - (j + .5) / PX) * k.s, x = imBild(b, k.o[0] + F.u[0] * p + F.v[0] * q, k.o[1] + F.u[1] * p + F.v[1] * q, k.o[2] + F.u[2] * p + F.v[2] * q); if (!x) continue; const X = Math.max(0, Math.min(B.w - 1.001, x[0] * B.w - .5)), Y = Math.max(0, Math.min(B.h - 1.001, x[1] * B.h - .5)), x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, z = 4 * (y0 * B.w + x0), t = 3 * (j * PX + i); for (let c = 0; c < 3; c++) rgb[t + c] = (B.d[z + c] * (1 - fx) + B.d[z + 4 + c] * fx) * (1 - fy) + (B.d[z + 4 * B.w + c] * (1 - fx) + B.d[z + 4 * B.w + 4 + c] * fx) * fy; }
    um?.(rgb); const H = [0, 1, 2].map(() => new Uint32Array(256)); for (let i = 0; i < PX * PX; i++) { for (let c = 0; c < 3; c++) { D[4 * i + c] = rgb[3 * i + c]; H[c][rgb[3 * i + c]]++; } D[4 * i + 3] = 255; }
    aus.push({ wo: F.wo, s: k.s, w: PX, d: D, farbe: H.map((h) => { let s = 0, v = 0; while (s + h[v] < PX * PX / 2) s += h[v++]; return v; }) }); } }
  return aus;
}
