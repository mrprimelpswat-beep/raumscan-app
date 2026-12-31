// Apples Raumerkennung (RoomPlan) mit dem eigenen Messkern verbinden: Sie kennt Form, Türen und Fenster, der LiDAR misst die Millimeter.
// Beide arbeiten unabhängig voneinander. Stimmen sie überein, reicht ein Durchgang.
import { kante } from "./lidar.js";
const ort = (M, x = 0, y = 0) => [M[12] + M[0] * x + M[4] * y, -(M[14] + M[2] * x + M[6] * y), M[13] + M[1] * x + M[5] * y];
const strecke = (f) => ({ a: ort(f.M, -f.g[0] / 2), b: ort(f.M, f.g[0] / 2), unten: f.M[13] - f.g[1] / 2, oben: f.M[13] + f.g[1] / 2, l: f.g[0], sicher: f.sicher, rund: !!f.rund });
const weit = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), inhalt = (p) => p.reduce((s, q, i) => { const b = p[(i + 1) % p.length]; return s + q[0] * b[1] - b[0] * q[1]; }, 0) / 2;
const kreuzt = (p) => { const n = p.length, seite = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; const [a, b, c, d] = [p[i], p[i + 1], p[j], p[(j + 1) % n]]; if (seite(a, b, c) * seite(a, b, d) < -1e-9 && seite(c, d, a) * seite(c, d, b) < -1e-9) return true; } return false; };
const median = (L) => [...L].sort((a, b) => a - b)[L.length >> 1];

/** Wände zu einem geschlossenen Umriss verketten. Zwischen zwei Wänden sitzt die Ecke auf dem Schnitt ihrer Linien. */
function kette(W) {
  const frei = W.map((w) => ({ ...w })), L = [frei.sort((x, y) => y.l - x.l).shift()]; let luecken = 0;
  while (frei.length) { const e = L.at(-1).b; let best = null; frei.forEach((w, i) => { for (const um of [false, true]) { const d = weit(e, um ? w.b : w.a); if (!best || d < best.d) best = { d, i, um }; } }); if (best.d > 1.6 || (best.d > weit(e, L[0].a) + .02 && weit(e, L[0].a) < .35)) break; const [w] = frei.splice(best.i, 1); if (best.um) [w.a, w.b] = [w.b, w.a]; luecken += Math.max(0, best.d - .3); L.push(w); }
  if (L.length < 3) return null; luecken += Math.max(0, weit(L.at(-1).b, L[0].a) - .3); const rest = frei.reduce((s, w) => s + w.l, 0), ganz = W.reduce((s, w) => s + w.l, 0); if (rest > .15 * ganz || luecken > .3 * ganz) return null;
  const p = []; L.forEach((w, i) => { const v = L[(i + L.length - 1) % L.length], r = [v.b[0] - v.a[0], v.b[1] - v.a[1]], s = [w.b[0] - w.a[0], w.b[1] - w.a[1]], x = (r[0] * s[1] - r[1] * s[0]) / (Math.hypot(...r) * Math.hypot(...s) || 1);
    if (Math.abs(x) > .26) { const t = ((w.a[0] - v.a[0]) * s[1] - (w.a[1] - v.a[1]) * s[0]) / (r[0] * s[1] - r[1] * s[0]), q = [v.a[0] + r[0] * t, v.a[1] + r[1] * t]; if (weit(q, v.b) < .6 && weit(q, w.a) < .6) return void p.push(q); }
    if (weit(v.b, w.a) < .05 && Math.abs(x) < .05) return; // dieselbe Wand in zwei Stücken
    if (weit(v.b, w.a) < .03) p.push([(v.b[0] + w.a[0]) / 2, (v.b[1] + w.a[1]) / 2]); else p.push([v.b[0], v.b[1]], [w.a[0], w.a[1]]); });
  return p;
}
/** Umriss aus den erkannten Wänden, sonst aus der Bodenfläche. null, wenn daraus kein sauberer Raum wird. */
export function planUmriss(rp) {
  const W = (rp?.waende ?? []).map(strecke).filter((w) => w.l > .08); if (W.length < 3) return null; const boden = median(W.map((w) => w.unten)), decke = median(W.map((w) => w.oben)) - boden, taugt = (p) => p && p.length > 2 && !kreuzt(p) && Math.abs(inhalt(p)) > 1;
  let p = W.some((w) => w.rund) ? null : kette(W); if (!taugt(p)) { const f = (rp.boden ?? []).filter((x) => x.ecken?.length > 2).sort((x, y) => y.g[0] * y.g[1] - x.g[0] * x.g[1])[0]; p = f && f.ecken.map(([x, y, z]) => { const q = ort(f.M, x, y); return [q[0] + f.M[8] * z, q[1] - f.M[10] * z]; }); if (!taugt(p)) return null; }
  if (inhalt(p) < 0) p.reverse(); const E = p.map((_, i) => kante(p, i));
  return { p, boden, decke: decke > 1.8 ? decke : null, sicher: E.map((e) => W.some((w) => w.sicher > 0 && abstand(e, w) < .12)), quelle: "plan" };
}
const abstand = (e, w) => { const m = [(w.a[0] + w.b[0]) / 2 - e.a[0], (w.a[1] + w.b[1]) / 2 - e.a[1]], r = [(w.b[0] - w.a[0]) / w.l, (w.b[1] - w.a[1]) / w.l]; if (Math.abs(r[0] * e.r[0] + r[1] * e.r[1]) < .97) return 9; const u = m[0] * e.r[0] + m[1] * e.r[1]; return u < -.2 || u > e.l + .2 ? 9 : Math.abs(m[0] * e.n[0] + m[1] * e.n[1]); };

/** Welcher Umriss passt besser zu den Messpunkten? eigen: aus dem LiDAR, plan: von Apple */
export function waehle(D, rp, eigen = D.umriss()) {
  const plan = planUmriss(rp); if (!plan) return eigen; if (!eigen) { return D.n > 25 ? { ...plan, stellen: [], ecken: D.eckSicht(plan.p, plan.boden, plan.decke ?? 2.4) } : null; }
  plan.boden = eigen.boden; plan.decke = eigen.decke ?? plan.decke; const B = D.raum.belege({ p: eigen.p, boden: eigen.boden, decke: eigen.decke ?? 2.4 }), zahl = (p) => B.pruefe(p).stellen.filter((x) => x.art !== "ecke").length, a = zahl(eigen.p), b = zahl(plan.p);
  if (b < a || (a === b && plan.p.length !== eigen.p.length && !eigen.sicher.every(Boolean))) return { ...plan, stellen: B.pruefe(plan.p).stellen, ecken: D.eckSicht(plan.p, plan.boden, plan.decke ?? 2.4) };
  return eigen;
}

/** Türen und Fenster von Apple auf die gemessenen Wände legen und mit den eigenen vereinen; jede Wand gegenprüfen. Ändert m. */
export function verbinde(m, rp) {
  if (!rp?.waende?.length) return null; const E = m.p.map((_, i) => kante(m.p, i)), W = rp.waende.map(strecke), wo = (f) => { const q = ort(f.M), r = [f.M[0], -f.M[2]]; let b = null; E.forEach((e, i) => { const x = q[0] - e.a[0], y = q[1] - e.a[1], d = Math.abs(x * e.n[0] + y * e.n[1]), u = x * e.r[0] + y * e.r[1]; if (Math.abs(r[0] * e.r[0] + r[1] * e.r[1]) > .9 && d < .4 && u > 0 && u < e.l && (!b || d < b.d)) b = { i, d, u }; }); return b; };
  const alt = [...m.oeff], neu = [], genutzt = new Set();
  for (const [L, art] of [[rp.tueren, "tuer"], [rp.offen, "tuer"], [rp.fenster, "fenster"]]) for (const f of L ?? []) {
    const s = wo(f); if (!s) continue; const e = E[s.i], von = Math.max(0, s.u - f.g[0] / 2), bis = Math.min(e.l, s.u + f.g[0] / 2), unten = art === "tuer" ? 0 : Math.max(0, f.M[13] - f.g[1] / 2 - m.boden), oben = Math.min(m.h ?? 9, f.M[13] + f.g[1] / 2 - m.boden); if (bis - von < .3 || neu.some((o) => o.wand === s.i && Math.min(o.bis, bis) - Math.max(o.von, von) > .5 * (bis - von))) continue;
    const X = alt.filter((o) => o.wand === s.i && Math.min(o.bis, bis) - Math.max(o.von, von) > .3 * Math.min(o.breite, bis - von)), o = X.sort((x, y) => y.breite - x.breite)[0]; X.forEach((x) => genutzt.add(x)); const nimm = (k, w, tol) => (o && Math.abs(o[k] - w) < tol && (o.scharf || o.kamera?.[k]?.gut) ? o[k] : w), n = { ...(o ?? {}), wand: s.i, art, von: nimm("von", von, .12), bis: nimm("bis", bis, .12), unten: art === "tuer" ? 0 : nimm("unten", unten, .12), oben: nimm("oben", oben, .12), plan: true, ...(f.auf != null && { auf: f.auf }) };
    delete n.verstellt; n.breite = n.bis - n.von; n.rand = n.von < .05 || n.bis > e.l - .05; n.echo = Math.max(.5, o?.echo ?? 0); n.sicht ??= [true, true]; n.scharf = f.sicher > 0 || !!o?.scharf; neu.push(n);
  }
  for (const o of alt) if (!genutzt.has(o)) neu.push({ ...o, einzeln: true, scharf: false }); // nur vom LiDAR gesehen: nachfragen
  m.oeff = neu.sort((a, b) => a.wand - b.wand || a.von - b.von); m.waende.forEach((w, i) => { w.luecken = (w.luecken ?? []).filter((l) => !m.oeff.some((o) => o.wand === i && Math.min(o.bis, l.bis) - Math.max(o.von, l.von) > .5 * (l.bis - l.von))); });
  const zweifel = E.map((e, i) => { if (e.l < .45) return null; let b = null; for (const w of W) { const d = abstand(e, w); if (d < 9 && (!b || d < Math.abs(b.d))) { const q = [(w.a[0] + w.b[0]) / 2 - e.a[0], (w.a[1] + w.b[1]) / 2 - e.a[1]]; b = { d: q[0] * e.n[0] + q[1] * e.n[1] }; } } if (!b) return { art: "plan", d: null, text: "Diese Wand sieht nur eine der beiden Messungen. Schau kurz, ob sie stimmt." }; return Math.abs(b.d) > .06 ? { art: "plan", d: b.d, text: `Die zweite Messung sieht diese Wand ${Math.round(Math.abs(b.d) * 100)} cm weiter ${b.d < 0 ? "außen" : "innen"}.` } : null; });
  return { zweifel, gut: zweifel.every((x) => !x) && !neu.some((o) => o.einzeln) };
}
/** Möbelnamen von Apple übernehmen, wo ein gescanntes Stück an derselben Stelle steht. */
export function benenne(moebel, rp, erlaubt) {
  for (const m of moebel) { const c = [(m.a[0] + m.c[0]) / 2, (m.a[1] + m.c[1]) / 2], o = (rp?.moebel ?? []).filter((o) => o.sicher > 0 && erlaubt.includes(o.art)).map((o) => ({ o, d: weit(ort(o.M), c) })).sort((x, y) => x.d - y.d)[0]; if (o && o.d < .3 && Math.abs(o.o.g[0] * o.o.g[2] - m.l * m.t) < .5 * m.l * m.t && !(o.o.art === "Tisch" && /tisch/i.test(m.art)) && !(o.o.art === "Schrank" && /Kommode|Regal|schrank/i.test(m.art))) m.art = o.o.art; } return moebel;
}
