// Farbtreue: Lampenlicht färbt alles ein. Die Zimmerdecke gilt als weiß und liefert den Weißabgleich; Tür, Fenster und Boden werden mit der Wand daneben verglichen.
import { kante } from "./lidar.js";
const WEISS = .84, lin = (v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), rund = (v) => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * Math.min(1, v) ** (1 / 2.4) - .055));
const hell = (q) => .2126 * q[0] + .7152 * q[1] + .0722 * q[2], mitte = (L) => { const S = [...L].sort((a, b) => a - b); return S[S.length >> 1]; }, farbe = (L, min = 12) => (L.length < min ? null : [0, 1, 2].map((c) => mitte(L.map((q) => q[c]))));
const innen = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
/** Fast neutral und hell ist weiß: Reste vom Lampenlicht sollen keine cremefarbene Tür ergeben. */
export function gerundet(q) { const m = Math.max(...q), s = m ? (m - Math.min(...q)) / m : 0, h = hell(q); if (s < .2 && h > .5) return [250, 250, 250]; const n = s < .13 ? [h, h, h] : q; return n.map(rund); }
export function farbname(f) { if (!f) return ""; const [r, g, b] = f, m = Math.max(r, g, b), n = Math.min(r, g, b), s = m ? (m - n) / m : 0; if (s < .12) return m > 238 ? "Weiß" : m > 185 ? "Hellgrau" : m > 95 ? "Grau" : m > 45 ? "Dunkelgrau" : "Schwarz"; const w = (Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180 / Math.PI + 360) % 360; if (w > 12 && w < 52) return m > 215 && s < .35 ? "Creme" : m > 165 ? "Helles Holz" : m > 95 ? "Holz" : "Dunkles Holz"; return w <= 12 || w > 335 ? "Rot" : w < 70 ? "Gelb" : w < 165 ? "Grün" : w < 260 ? "Blau" : "Violett"; }
/** F: Farbraum, m: { p, h, boden, oeff }, blaetter: Türblätter aus netz.js. Ergebnis: { wand, decke, boden, oeff: [{ rahmen, blatt }], um(rgb) } */
export function messe(F, m, blaetter = []) {
  const h = m.h ?? 2.5, E = m.p.map((_, i) => kante(m.p, i)), decke = [], wand = E.map(() => []), boden = [], tief = [], O = m.oeff.map(() => ({ rahmen: [], nah: [], blatt: [] }));
  for (let i = 0; i < F.n; i++) {
    const x = F.ort[3 * i], y = -F.ort[3 * i + 2], H = F.ort[3 * i + 1] - m.boden; if (H < -.05 || H > h + .06) continue; let q = null; const c = () => (q ??= [lin(F.rgb[3 * i]), lin(F.rgb[3 * i + 1]), lin(F.rgb[3 * i + 2])]), drin = innen(m.p, x, y);
    if (drin && H > h - .035) { decke.push(c()); continue; } if (drin && H < .035) { boden.push(c()); continue; }
    if (H > .1) E.forEach((e, k) => { const dx = x - e.a[0], dy = y - e.a[1], d = dx * e.n[0] + dy * e.n[1]; if (d > .06 || d < -.06) return; const u = dx * e.r[0] + dy * e.r[1]; if (u < .05 || u > e.l - .05) return; let nah = false;
      m.oeff.forEach((o, z) => { if (o.wand !== k) return; const a = Math.max(o.von - u, u - o.bis), b = Math.max(o.unten - H, H - o.oben), w = Math.max(a, b); if (w > .22 || (o.art === "tuer" && H < .1)) { if (w > .22 && w < .5 && Math.abs(d) < .035) O[z].nah.push(c()); return; } nah = true; if (w > .005 && w < .065) O[z].rahmen.push(c()); }); if (!nah && Math.abs(d) < .035) { wand[k].push(c()); if (H < 1.2) tief.push(c()); } });
    for (const b of blaetter) { const dx = x - b.a[0], dy = y - b.a[1], l = dx * b.u[0] + dy * b.u[1], d = dx * b.q[0] + dy * b.q[1]; if (l > .1 && l < b.b - .1 && Math.abs(d) < .05 && H > .15 && H < 1.9 && O[b.nr]) O[b.nr].blatt.push(c()); }
  }
  const alle = wand.flat(), fw = farbe(alle, 60), fd = farbe(decke, 60) ?? fw; if (!fw || !fd) return null; const L = hell(fd), g = fd.map((v) => L / Math.max(1e-4, v)), ab = (q) => q && q.map((v, k) => v * g[k]);
  const neutral = (q) => { const M = Math.max(...q); return (M - Math.min(...q)) / M < .2; }, w = ab(fw), r = hell(w) / L, wandE = neutral(w) && r > .3 ? [WEISS, WEISS, WEISS] : w.map((v) => Math.min(WEISS, v / L * WEISS)), je = WEISS / hell(neutral(w) && r > .3 ? w : ab(fd));
  const neben = (q, n) => { if (!q) return null; const a = ab(q), b = ab(n ?? fw), k = hell(wandE) / Math.max(1e-4, hell(b)); return a.map((v) => Math.min(.95, v * k)); };
  return { wand: gerundet(wandE), decke: [250, 250, 250], boden: farbe(boden, 60) && gerundet(neben(farbe(boden, 60), farbe(tief, 60))), oeff: O.map((o) => { const n = farbe(o.nah, 25), a = farbe(o.rahmen), b = farbe(o.blatt, 40); return { rahmen: a && gerundet(neben(a, n)), blatt: b && gerundet(neben(b, n)) }; }),
    /** Weißabgleich für ein ganzes Netz (RGB je Ecke) */ um(c) { const T = g.map((k) => Uint8Array.from({ length: 256 }, (_, v) => Math.max(0, Math.min(255, rund(Math.min(1, lin(v) * k * Math.min(4, je))))))); for (let i = 0; i < c.length; i++) c[i] = T[i % 3][c[i]]; return c; } };
}
