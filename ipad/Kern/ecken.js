// Linien und Ecken einzeln berichtigen: Jede Änderung betrifft nur die Stelle selbst, alle anderen Wände behalten ihre Lage auf den Millimeter.
import { kante } from "./lidar.js";
const median = (L) => { const S = [...L].sort((a, b) => a - b), n = S.length; return n ? (S[(n - 1) >> 1] + S[n >> 1]) / 2 : null; };
const inhalt = (p) => p.reduce((s, q, i) => { const b = p[(i + 1) % p.length]; return s + q[0] * b[1] - b[0] * q[1]; }, 0) / 2, weit = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const kreuz = (r, s) => r[0] * s[1] - r[1] * s[0], mal = (r, s) => r[0] * s[0] + r[1] * s[1];
/** Schnitt zweier Geraden (Punkt, Richtung), null bei fast gleicher Richtung */
const treffen = (a, r, b, s) => { const x = kreuz(r, s); if (Math.abs(x) < .26) return null; const t = ((b[0] - a[0]) * s[1] - (b[1] - a[1]) * s[0]) / x; return [a[0] + r[0] * t, a[1] + r[1] * t]; };
/** Ergibt das noch einen Raum? Keine Kreuzung, kein Umklappen, keine Wand ohne Länge */
export function taugt(p) {
  const n = p.length; if (n < 3 || !(inhalt(p) > .5)) return false; for (let i = 0; i < n; i++) if (kante(p, i).l < .01) return false; const s = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; const a = p[i], b = p[i + 1], c = p[j], d = p[(j + 1) % n]; if (s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0) return false; } return true;
}
// Arbeitsform: je Ecke { q: Ort, her: alte Nummern der Wand, die hier beginnt }
const auf = (p) => p.map((q, i) => ({ q: [q[0], q[1]], her: [i] })), zu = (L) => { const p = L.map((x) => x.q); return taugt(p) ? { p, her: L.map((x) => x.her) } : null; };
/** Ecken ohne Knick an den genannten Stellen auflösen */
function glatt(L, stellen) { for (const x of stellen) { const i = L.indexOf(x); if (i < 0 || L.length < 4) continue; const v = L[(i + L.length - 1) % L.length], w = L[(i + 1) % L.length], a = weit(v.q, x.q), b = weit(x.q, w.q); if (a < .012 || b < .012 || (Math.abs(kreuz([x.q[0] - v.q[0], x.q[1] - v.q[1]], [w.q[0] - x.q[0], w.q[1] - x.q[1]])) / (a * b) < .012 && mal([x.q[0] - v.q[0], x.q[1] - v.q[1]], [w.q[0] - x.q[0], w.q[1] - x.q[1]]) > 0)) { v.her = a < .012 ? x.her : [...v.her, ...x.her]; L.splice(i, 1); } } return L; }

/** Eine Linie löschen. Die Nachbarn schließen die Lücke: Sie treffen sich in einer Ecke, oder aus einem Absatz wird eine gerade Wand. */
export function linieWeg(p, i) {
  const n = p.length, L = auf(p), v = (i + n - 1) % n, w = (i + 1) % n, z = (i + 2) % n, V = kante(p, v), N = kante(p, w); if (n < 4) return null;
  const q = treffen(V.a, V.r, N.a, N.r);
  if (q && weit(q, p[i]) < 4 && weit(q, p[w]) < 4) { L[w].q = q; L.splice(i, 1); return zu(L); }
  if (q || n < 5) return null;
  if (mal(V.r, N.r) > 0) { // Absatz: die längere Wand gibt die Linie vor
    const lang = V.l >= N.l, r = lang ? V : N, a = lang ? kante(p, z) : kante(p, (v + n - 1) % n), k = lang ? z : v, s = treffen(r.a, r.r, a.a, a.r) ?? [L[k].q[0] + r.n[0] * mal([r.a[0] - L[k].q[0], r.a[1] - L[k].q[1]], r.n), L[k].q[1] + r.n[1] * mal([r.a[0] - L[k].q[0], r.a[1] - L[k].q[1]], r.n)];
    L[k].q = s; L[v].her = lang ? [v, w] : [w, v]; const weg = new Set([L[i], L[w]]); return zu(L.filter((x) => !weg.has(x)));
  }
  const a = L[v], b = L[z], weg = new Set([L[i], L[w]]); a.her = [i]; return zu(glatt(L.filter((x) => !weg.has(x)), [a, b])); // Kopf einer Nische oder eines Vorsprungs: beides fällt weg
}
/** Eine Ecke löschen: Aus ihren zwei Wänden wird eine gerade. */
export function eckeWeg(p, k) { const L = auf(p), v = L[(k + p.length - 1) % p.length]; if (p.length < 4) return null; v.her = kante(p, k).l > kante(p, (k + p.length - 1) % p.length).l ? [k, ...v.her] : [...v.her, k]; L.splice(k, 1); return zu(L); }
/** Eine Ecke an einen Ort setzen. gerade: Ihre zwei Wände bleiben gleich gerichtet und rücken nach; sonst bewegt sich nur die Ecke. */
export function eckeAn(p, k, z, gerade = true) {
  const n = p.length, L = auf(p), v = (k + n - 1) % n, w = (k + 1) % n; L[k].q = [z[0], z[1]]; if (!gerade) return zu(L);
  const A = kante(p, v), B = kante(p, k); if (Math.abs(kreuz(A.r, B.r)) < .26) return zu(L); const ruecke = (j, r, nachbar) => { const e = kante(p, nachbar), s = treffen(z, r.r, e.a, e.r), d = mal([z[0] - p[j][0], z[1] - p[j][1]], r.n); L[j].q = s ?? [p[j][0] + r.n[0] * d, p[j][1] + r.n[1] * d]; };
  if (n > 3) { ruecke(v, A, (v + n - 1) % n); ruecke(w, B, w); } return zu(L);
}
/** Neue Ecke mitten in Wand i. */
export function eckeNeu(p, i, z) { const L = auf(p); L.splice(i + 1, 0, { q: [z[0], z[1]], her: [i] }); return zu(L); }
/** Nächste Ecke und nächste Wand zu einem Ort: { k, dk, i, di } */
export function naechste(p, [x, y]) { let k = 0, dk = 1e9, i = 0, di = 1e9; p.forEach((q, j) => { const d = Math.hypot(q[0] - x, q[1] - y), e = kante(p, j), u = Math.max(0, Math.min(e.l, (x - e.a[0]) * e.r[0] + (y - e.a[1]) * e.r[1])), t = Math.hypot(x - e.a[0] - e.r[0] * u, y - e.a[1] - e.r[1] * u); if (d < dk) { dk = d; k = j; } if (t < di) { di = t; i = j; } }); return { k, dk, i, di }; }

/** Neuen Umriss in einen Raum einsetzen. Türen, Fenster und Fragen bleiben an ihrem Ort in der Welt; Prüfstände gelten nur für unveränderte Wände weiter. Ergebnis: neue Felder und verlorene Öffnungen. */
export function umsetzen(r, { p, her }) {
  const gleich = her.map((H, j) => { const a = kante(p, j); return H.find((i) => { const b = kante(r.p, i); return weit(a.a, b.a) < .001 && weit(a.b, b.b) < .001; }) ?? null; }), nr = new Map(); gleich.forEach((i, j) => i !== null && nr.set(i, j));
  const verlegt = (o) => { const e = kante(r.p, o.wand), pt = (t) => [e.a[0] + e.r[0] * t, e.a[1] + e.r[1] * t]; let b = null; her.forEach((H, j) => { if (!H.includes(o.wand)) return; const f = kante(p, j); if (mal(e.r, f.r) < .8) return; const u = (q) => mal([q[0] - f.a[0], q[1] - f.a[1]], f.r), von = Math.max(0, u(pt(o.von))), bis = Math.min(f.l, u(pt(o.bis))); if (bis - von > (b?.bis - b?.von || 0)) b = { j, von, bis }; }); return b && b.bis - b.von > .5 * (o.bis - o.von) ? { ...o, wand: b.j, von: b.von, bis: b.bis, ...(o.breite !== undefined && { breite: b.bis - b.von }) } : null; };
  const neu = (r.oeff ?? []).map(verlegt), stelle = new Map(); let z = 0; neu.forEach((o, i) => o && stelle.set(i, z++));
  const fragen = (r.fragen ?? []).flatMap((f) => { if (f.art === "oeffnung" && !stelle.has(f.nr)) return []; const x = verlegt(f); return x ? [f.art === "oeffnung" ? { ...x, nr: stelle.get(f.nr) } : x] : []; });
  const um = (t) => { let weg = false; const s = t.replace(/\bWand (\d+)\b/g, (a, n) => { const j = nr.get(n - 1); if (j === undefined) weg = true; return `Wand ${j + 1}`; }); return weg ? [] : [s]; }; // Hinweise zu gelöschten oder bewegten Wänden sind überholt
  return { lose: (r.oeff ?? []).filter((_, i) => !neu[i]), felder: { p, oeff: neu.filter(Boolean), fragen, zweifel: gleich.map((i) => (i === null ? [] : r.zweifel?.[i] ?? [])), klar: gleich.flatMap((i, j) => (i !== null && r.klar?.includes(i) ? [j] : [])), mess: Object.fromEntries(gleich.flatMap((i, j) => (i !== null && r.mess?.[i] ? [[j, r.mess[i]]] : []))), offen: (r.offen ?? []).flatMap(um), punkte: (r.punkte ?? []).flatMap(um), ...(r.muster && { muster: r.muster.flatMap((x) => { if (!/^w\d+$/.test(x.wo)) return [x]; const j = her.findIndex((H) => H.includes(+x.wo.slice(1))); return j < 0 ? [] : [{ ...x, wo: "w" + j }]; }).filter((x, i, L) => L.findIndex((y) => y.wo === x.wo) === i) }) } };
}

// ---------------------------------------------------------------- Beim Scannen: Korrekturen überstehen jede neue Berechnung
/** Passt Wand i von p zu einer gelöschten Linie? Eine deutlich längere Wand an derselben Stelle ist eine andere. */
const gemeint = (e, w) => { const l = weit(w.a, w.b), r = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l], m = [(w.a[0] + w.b[0]) / 2 - e.a[0], (w.a[1] + w.b[1]) / 2 - e.a[1]], u = mal(m, e.r); return Math.abs(mal(r, e.r)) > .94 && Math.abs(mal(m, e.n)) < .12 && u > -.1 && u < e.l + .1 && e.l < Math.max(1.6 * l, l + .25) && e.l > .4 * l; };
/** K: { weg: [{ a, b }], fest: [[x, y]] }. Gibt Umriss und Herkunft zurück, damit sich alles Übrige zuordnen lässt. */
export function korrigiere(p, K) {
  let e = { p: p.map((q) => [q[0], q[1]]), her: p.map((_, i) => [i]) }; const dann = (x) => { if (x) e = { p: x.p, her: x.her.map((H) => [...new Set(H.flatMap((i) => e.her[i]))]) }; return !!x; };
  for (const w of K.weg) for (let t = 0; t < 2; t++) { const i = e.p.findIndex((_, k) => gemeint(kante(e.p, k), w)); if (i < 0 || !dann(linieWeg(e.p, i))) break; }
  const an = []; for (const z of K.fest) { const n = naechste(e.p, z); if (n.dk < .45 && !an.some((a) => weit(a, e.p[n.k]) < .001)) dann(eckeAn(e.p, n.k, z)) || dann(eckeAn(e.p, n.k, z, false)); else if (n.di < .6) dann(eckeNeu(e.p, n.i, z)); an.push(z); for (const a of an) { const k = naechste(e.p, a); if (k.dk > .0005 && k.dk < .6) dann(eckeAn(e.p, k.k, a, false)); } }
  return e;
}
/** Auf einen vollständigen Umriss des Messkerns anwenden */
export function korrigiert(u, K, D) { if (!u || (!K.weg.length && !K.fest.length)) return u; const e = korrigiere(u.p, K), fest = (q) => K.fest.some((z) => weit(z, q) < .002); return { ...u, p: e.p, sicher: e.her.map((H) => H.some((i) => u.sicher?.[i])), ecken: D.eckSicht(e.p, u.boden, u.decke ?? 2.4).map((x, i) => x || fest(e.p[i])), stellen: (u.stellen ?? []).filter((s) => s.art !== "ecke" && s.art !== "wand") }; }
/** Zwergwände aus Rauschen: kürzer als 5 cm und ohne eigene Messung. Gibt den bereinigten Umriss oder null. */
export function ohneZwerge(m) { let e = null, p = m.p, W = m.waende; for (let r = 0; r < 6; r++) { const i = p.findIndex((_, k) => { const l = kante(p, k).l; return l < .05 && (W[k]?.streu == null || W[k].spalten < 3); }), x = i >= 0 && linieWeg(p, i); if (!x) break; W = x.her.map((H) => W[H[0]]); p = x.p; e = p; } return e; }

// ---------------------------------------------------------------- Zielen mit der Kamera
/** Wo zeigt die Bildmitte hin? { wand } oder { ecke } im Umriss, null wenn beides nicht passt. */
export function angezielt(p, boden, h, M) {
  const o = [M[12], -M[14], M[13]], v = [-M[8], M[10], -M[9]]; let b = null; p.forEach((q, k) => { const x = q[0] - o[0], y = q[1] - o[1], l = Math.hypot(v[0], v[1]) || 1e-9, t = (x * v[0] + y * v[1]) / l, d = Math.abs(x * v[1] - y * v[0]) / l, z = o[2] + v[2] / l * t - boden; if (t > .3 && z > -.3 && z < h + .3 && d / t < .055 && (!b || t < b.t)) b = { ecke: k, t }; });
  let w = null; p.forEach((_, i) => { const e = kante(p, i), n = v[0] * e.n[0] + v[1] * e.n[1]; if (n > -.05) return; const t = ((e.a[0] - o[0]) * e.n[0] + (e.a[1] - o[1]) * e.n[1]) / n, u = (o[0] + v[0] * t - e.a[0]) * e.r[0] + (o[1] + v[1] * t - e.a[1]) * e.r[1], z = o[2] + v[2] * t - boden; if (t > .2 && u > 0 && u < e.l && z > -.35 && z < h + .35 && (!w || t < w.t)) w = { wand: i, t }; });
  return b && (!w || b.t < w.t + .4) ? { ecke: b.ecke, wand: w?.wand } : w && { wand: w.wand };
}
/** Die echte Ecke nahe der Bildmitte: Zwei senkrechte Flächen suchen und ihre Schnittlinie nehmen. Genauer als jedes Zielen mit der Hand.
 *  { x, y, z, genau }; genau = false: keine zwei Flächen gefunden, es gilt der angezielte Punkt. */
export function zielecke(T, w, h, M, P) {
  const pt = (i, j) => { const d = T[j * w + i] / 1000; if (!(d > .25 && d < 4.8)) return null; const x = ((2 * (i + .5)) / w - 1 + P[2]) * d / P[0], y = (1 - (2 * (j + .5)) / h + P[3]) * d / P[1]; return [M[0] * x + M[4] * y - M[8] * d + M[12], -(M[2] * x + M[6] * y - M[10] * d + M[14]), M[1] * x + M[5] * y - M[9] * d + M[13]]; };
  const mi = []; for (let j = (h >> 1) - 3; j <= (h >> 1) + 3; j++) for (let i = (w >> 1) - 3; i <= (w >> 1) + 3; i++) { const q = pt(i, j); if (q) mi.push(q); } if (mi.length < 8) return null; const z = [0, 1, 2].map((k) => median(mi.map((q) => q[k])));
  const L = [], o = [M[12], -M[14], M[13]]; for (let j = Math.round(h * .14); j < h * .86; j++) for (let i = Math.round(w * .14); i < w * .86; i++) { const q = pt(i, j), a = pt(i - 2, j), b = pt(i + 2, j), c = pt(i, j - 2), d = pt(i, j + 2); if (!q || !a || !b || !c || !d || Math.hypot(q[0] - z[0], q[1] - z[1]) > 1) continue; const r = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], s = [d[0] - c[0], d[1] - c[1], d[2] - c[2]]; if (Math.hypot(...r) > .3 || Math.hypot(...s) > .3) continue; let n = [r[1] * s[2] - r[2] * s[1], r[2] * s[0] - r[0] * s[2], r[0] * s[1] - r[1] * s[0]]; const l = Math.hypot(...n); if (!l || Math.abs(n[2]) / l > .25) continue; const k = Math.hypot(n[0], n[1]); n = [n[0] / k, n[1] / k]; if (n[0] * (o[0] - q[0]) + n[1] * (o[1] - q[1]) < 0) n = [-n[0], -n[1]]; L.push([q[0] - z[0], q[1] - z[1], n[0], n[1]]); }
  const punkt = { x: z[0], y: z[1], z: z[2], genau: false }, eben = (N, sperr) => { // stärkste Ebene, nahe an der Bildmitte zählt mehr
    const H = new Float32Array(36); for (const q of N) H[Math.floor((Math.atan2(q[3], q[2]) + Math.PI) / (2 * Math.PI) * 35.999)]++; let best = null; for (let g = 0; g < 36; g++) { const s = H[(g + 35) % 36] + H[g] + H[(g + 1) % 36], t = (g + .5) * Math.PI / 18 - Math.PI; if (s < 50 || (sperr !== undefined && Math.abs(Math.sin(t - sperr)) < .5)) continue; if (!best || s > best.s) best = { s, t }; } if (!best) return null;
    let n = [Math.cos(best.t), Math.sin(best.t)]; const G = N.filter((q) => q[2] * n[0] + q[3] * n[1] > .95); if (G.length < 50) return null; n = [0, 1].map((k) => G.reduce((s, q) => s + q[2 + k], 0)); const l = Math.hypot(...n); n = [n[0] / l, n[1] / l]; const F = new Map(); for (const q of G) { const k = Math.round((q[0] * n[0] + q[1] * n[1]) / .015); F.set(k, (F.get(k) ?? 0) + 1 / (.25 + Math.hypot(q[0], q[1]))); } let c = null; for (const k of F.keys()) { const s = (F.get(k - 1) ?? 0) + F.get(k) + (F.get(k + 1) ?? 0); if (!c || s > c.s) c = { k, s }; }
    let d = c.k * .015, I = []; for (let r = 0; r < 4; r++) { I = G.filter((q) => Math.abs(q[0] * n[0] + q[1] * n[1] - d) < (r ? .014 : .03)); if (I.length < 40) return null; const mx = I.reduce((s, q) => s + q[0], 0) / I.length, my = I.reduce((s, q) => s + q[1], 0) / I.length; let xx = 0, xy = 0, yy = 0; for (const q of I) { xx += (q[0] - mx) ** 2; xy += (q[0] - mx) * (q[1] - my); yy += (q[1] - my) ** 2; } const t = Math.atan2(2 * xy, xx - yy) / 2; let m = [-Math.sin(t), Math.cos(t)]; if (mal(m, n) < 0) m = [-m[0], -m[1]]; if (mal(m, n) > .97) n = m; d = mx * n[0] + my * n[1]; } return { n, d, t: Math.atan2(n[1], n[0]), I: I.length };
  };
  const A = eben(L); if (!A) return punkt; const B = eben(L, A.t); if (!B) return punkt; const x = kreuz(A.n, B.n); if (Math.abs(x) < .5) return punkt; const q = [(A.d * B.n[1] - B.d * A.n[1]) / x, (A.n[0] * B.d - B.n[0] * A.d) / x]; return Math.hypot(...q) < .35 ? { x: z[0] + q[0], y: z[1] + q[1], z: z[2], genau: true } : punkt;
}
