// Raumumriss aus Tiefenbildern: Wände, Boden und Decke von selbst finden. Meter; Plan x = Welt x, Plan y = -Welt z.
// Gewertet wird nur der Streifen dicht unter der Decke: Dort stehen kaum Möbel, und Türen und Fenster enden darunter.
import { Belege } from "./belege.js";
const NX = 30, NY = 44, KORN = .05;
const spitze = (H, von, bis, f = 2) => { let b = -1, w = 0; for (let i = von; i <= bis; i++) { let s = 0; for (let k = -f; k <= f; k++) s += H[i + k] ?? 0; if (s > w) { w = s; b = i; } } return b < 0 ? null : { i: b, w }; };

export class Raumbild {
  constructor() { this.n = 0; this.w = []; this.decke = []; this.zelle = new Map(); this.auf = new Float32Array(1200); this.ab = new Float32Array(1200); this.kam = []; }
  /** Ein Tiefenbild aufnehmen. tiefe(x, y) in Metern, x und y von 0 bis 1 ab oben links; M: Lage der Kamera, P: Projektion (je 16 Werte, spaltenweise) */
  dazu(tiefe, M, P) {
    const o = [M[12], M[13], M[14]], G = new Array(NX * NY);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const x = (i + .5) / NX, y = (j + .5) / NY, d = tiefe(x, y); if (!(d > .35 && d < 5.5)) continue;
      const a = ((2 * x - 1 + P[8]) * d) / P[0], b = ((1 - 2 * y + P[9]) * d) / P[5];
      G[j * NX + i] = [M[0] * a + M[4] * b - M[8] * d + o[0], M[1] * a + M[5] * b - M[9] * d + o[1], M[2] * a + M[6] * b - M[10] * d + o[2], d];
    }
    for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
      const q = G[j * NX + i], l = G[j * NX + i - 1], r = G[j * NX + i + 1], u = G[(j - 1) * NX + i], v = G[(j + 1) * NX + i]; if (!q || !l || !r || !u || !v) continue;
      if (Math.abs(l[3] + r[3] - 2 * q[3]) > .035 * q[3] || Math.abs(u[3] + v[3] - 2 * q[3]) > .035 * q[3]) continue; // Kante: Ecke oder Möbelrand
      const a = [r[0] - l[0], r[1] - l[1], r[2] - l[2]], b = [u[0] - v[0], u[1] - v[1], u[2] - v[2]]; let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const L = Math.hypot(...n); if (!L) continue; n = n.map((k) => k / L);
      if (n[0] * (o[0] - q[0]) + n[1] * (o[1] - q[1]) + n[2] * (o[2] - q[2]) < 0) n = n.map((k) => -k);
      const g = 1 / (1 + q[3] * q[3]), h = Math.round((q[1] + 6) * 100);
      if (n[1] > .85) { if (h > 0 && h < 1200) this.auf[h] += g; }
      else if (n[1] < -.85) { if (h > 0 && h < 1200) this.ab[h] += g; this.sammle(this.decke, "d", q, null, g, o); }
      else if (Math.abs(n[1]) < .35) this.sammle(this.w, "w", q, n, g, o);
    }
    this.n++; const k = this.kam.at(-1); if (!k || Math.hypot(k[0] - o[0], k[1] + o[2]) > .1) this.kam.push([o[0], -o[2]]);
  }
  sammle(L, t, q, n, g, o) { const s = t + Math.round(q[0] / .04) + "/" + Math.round(q[1] / .04) + "/" + Math.round(q[2] / .04), z = this.zelle.get(s) ?? 0; if (z > 5) return; this.zelle.set(s, z + 1); L.push([q[0], -q[2], q[1], n ? n[0] : 0, n ? -n[2] : 0, g, o[0], -o[2], o[1]]); }

  /** Aktueller Stand: { p: Ecken gegen den Uhrzeiger, sicher: je Wand wahr oder falsch, boden, decke } oder null. boden: Welthöhe aus dem AR-Bodentreffer, wenn bekannt */
  umriss(boden) { // erst die einfache Lösung; nur wenn sie nicht aufgeht, auch Knicke an Wandenden zulassen
    const L = [this.rechne(boden, false)]; if (!(L[0]?.dicht && L[0].sicher.every(Boolean))) L.push(this.rechne(boden, true)); const K = L.filter(Boolean); if (!K.length) return null;
    // Beide Vorschläge an den Messpunkten prüfen und nachbessern; der besser belegte gewinnt
    const u = K[0], B = this.belege(u), V = K.map((k) => ({ k, ...B.verbessere(k.p) })).sort((x, y) => x.s - y.s)[0], e = B.pruefe(V.p);
    return { ...V.k, p: V.p, sicher: e.waende.map((da, i) => da > .4 && e.durch[i] < .25), ecken: e.ecken, stellen: e.stellen, dicht: true, wert: V.s };
  }
  belege({ p, boden, decke }) { return new Belege(this.w.map((q) => [q[0], q[1], q[2] - boden, q[3], q[4], q[6], q[7], q[8] - boden]), p, decke); }
  rechne(boden, knicke) {
    if (boden == null) { const s = this.auf.reduce((a, b) => a + b, 0); let i = 0; for (; i < 1200; i++) { let k = 0; for (let j = -2; j <= 2; j++) k += this.auf[i + j] ?? 0; if (k > s * .06) break; } const b = i < 1200 && spitze(this.auf, i, i + 6); if (!b) return null; boden = b.i / 100 - 6; }
    const f = Math.round((boden + 6) * 100), dk = spitze(this.ab, f + 190, Math.min(f + 450, 1190), 3); let decke = null;
    if (dk && dk.w > 4) { let s = 0, w = 0; for (let k = -4; k <= 4; k++) { s += (dk.i + k) * this.ab[dk.i + k]; w += this.ab[dk.i + k]; } decke = s / w / 100 - 6 - boden; }
    if (!decke) return this.nichts("keine Decke");
    const unten = Math.max(decke - .38, Math.min(2.15, decke - .22)), duenn = (L, n) => (L.length > n ? L.filter((_, i) => Math.floor((i * n) / L.length) !== Math.floor(((i - 1) * n) / L.length)) : L), W = duenn(this.w.filter((q) => { const h = q[2] - boden; return h > unten && h < decke + .03; }), 7000); if (W.length < 80) return this.nichts("zu wenig Wand unter der Decke");
    // Hauptrichtung aus den Wandnormalen, danach liegen alle Wände auf zwei Achsen
    let c4 = 0, s4 = 0; for (const q of W) { const a = 4 * Math.atan2(q[4], q[3]); c4 += Math.cos(a) * q[5]; s4 += Math.sin(a) * q[5]; }
    let wi = Math.atan2(s4, c4) / 4; wi = this.feinwinkel(W, wi); const c = Math.cos(wi), s = Math.sin(wi), dreh = (x, y) => [x * c + y * s, -x * s + y * c];
    const A = [[], [], [], []]; // Normale +u, +v, -u, -v (zeigt in den Raum)
    for (const q of W) { const [x, y] = dreh(q[0], q[1]), [a, b] = dreh(q[3], q[4]), k = Math.abs(a) > Math.abs(b) ? (a > 0 ? 0 : 2) : b > 0 ? 1 : 3; if (Math.max(Math.abs(a), Math.abs(b)) > .9) A[k].push(k % 2 ? [y, x, q[5]] : [x, y, q[5]]); }
    const gip = A.map((L) => gipfel(L)), linien = gip.map((g) => g.map((e) => e.v)), kante = (k, wert, u, o) => { let n = 0; const F = new Set(); for (const q of A[k]) if (Math.abs(q[0] - wert) < .09 && q[1] > u && q[1] < o) F.add(Math.floor((q[1] - u) / .1)); n = F.size; return n / Math.max(1, Math.floor((o - u) / .1)); };
    const eins = (a, b) => { const L = [...a, ...b].sort((x, y) => x - y), E = []; for (const v of L) E.length && v - E.at(-1).at(-1) < .07 ? E.at(-1).push(v) : E.push([v]); return E.map((g) => g.reduce((x, y) => x + y) / g.length); };
    const U = eins(linien[0], linien[2]), V = eins(linien[1], linien[3]); if (U.length < 2 || V.length < 2) return this.nichts("zu wenige Wände");
    // Wo eine Wand mitten im Raum aufhört, knickt er ab, auch wenn die Querwand noch nicht im Bild war
    const echt = [U.slice(), V.slice()]; if (knicke) gip.forEach((g, k) => g.forEach((e) => { for (const w of e.enden) { const L = k % 2 ? U : V, E = echt[k % 2 ? 0 : 1]; if (w > E[0] + .14 && w < E.at(-1) - .14 && !L.some((x) => Math.abs(x - w) < .2)) L.push(w); } })); U.sort((a, b) => a - b); V.sort((a, b) => a - b);
    // Freier Raum: Deckenpunkte und Blicklinien zum Wandstreifen
    const frei = new Set(), setz = (x, y) => frei.add(Math.floor(x / KORN) + "/" + Math.floor(y / KORN));
    for (const q of this.decke) if (Math.abs(q[2] - boden - decke) < .12) setz(...dreh(q[0], q[1]));
    for (let i = 0; i < W.length; i += 3) { const q = W[i], a = dreh(q[6], q[7]), b = dreh(q[0], q[1]), l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let t = 0; t < l - .1; t += KORN) setz(a[0] + ((b[0] - a[0]) * t) / l, a[1] + ((b[1] - a[1]) * t) / l); }
    const nu = U.length - 1, nv = V.length - 1, anteil = (i, j) => { let n = 0, g = 0; for (let x = U[i] + KORN / 2; x < U[i + 1]; x += KORN) for (let y = V[j] + KORN / 2; y < V[j + 1]; y += KORN) { g++; if (frei.has(Math.floor(x / KORN) + "/" + Math.floor(y / KORN))) n++; } return g ? n / g : 1; };
    const suche = (L, v) => L.findIndex((_, i) => v >= L[i] && v < L[i + 1]), drin = new Set(), stapel = [];
    const zahl = new Map(); for (const k of this.kam) { const [x, y] = dreh(...k), i = suche(U, x), j = suche(V, y); if (i >= 0 && j >= 0) { const s_ = i + "/" + j; zahl.set(s_, (zahl.get(s_) ?? 0) + 1); } }
    const start = [...zahl].sort((a, b) => b[1] - a[1])[0]; if (!start) return this.nichts("Standort außerhalb der Wände"); stapel.push(start[0]); drin.add(start[0]);
    const wand = (i, j, r) => r === 0 ? Math.max(kante(2, U[i + 1], V[j], V[j + 1]), kante(0, U[i + 1], V[j], V[j + 1])) : r === 2 ? Math.max(kante(0, U[i], V[j], V[j + 1]), kante(2, U[i], V[j], V[j + 1])) : r === 1 ? Math.max(kante(3, V[j + 1], U[i], U[i + 1]), kante(1, V[j + 1], U[i], U[i + 1])) : Math.max(kante(1, V[j], U[i], U[i + 1]), kante(3, V[j], U[i], U[i + 1]));
    while (stapel.length) { const [i, j] = stapel.pop().split("/").map(Number); for (const [a, b, r] of [[i + 1, j, 0], [i, j + 1, 1], [i - 1, j, 2], [i, j - 1, 3]]) { const k = a + "/" + b; if (a < 0 || b < 0 || a >= nu || b >= nv || drin.has(k) || wand(i, j, r) > .45 || anteil(a, b) < .35) continue; drin.add(k); stapel.push(k); } }
    // Rand ablaufen (innen liegt links), gerade Stücke zusammenfassen
    const R = new Map(), da = (i, j) => drin.has(i + "/" + j); let zuviel = false;
    for (const k of drin) { const [i, j] = k.split("/").map(Number); for (const [a, b, x0, y0, x1, y1, r] of [[i, j - 1, i, j, i + 1, j, 3], [i + 1, j, i + 1, j, i + 1, j + 1, 0], [i, j + 1, i + 1, j + 1, i, j + 1, 1], [i - 1, j, i, j + 1, i, j, 2]]) if (!da(a, b)) { const s_ = x0 + "/" + y0; if (R.has(s_)) zuviel = true; R.set(s_, { z: x1 + "/" + y1, r, w: wand(i, j, r), l: r % 2 ? U[i + 1] - U[i] : V[j + 1] - V[j], x0, y0 }); } }
    if (zuviel || !R.size) return this.nichts("Umriss nicht geschlossen");
    const S = []; let k = [...R.keys()][0]; const erst = k; do { const e = R.get(k); if (!e) return null; const v = S.at(-1); v && v.r === e.r ? ((v.w = (v.w * v.l + e.w * e.l) / (v.l + e.l)), (v.l += e.l)) : S.push({ ...e }); k = e.z; } while (k !== erst && S.length < 60);
    if (S.length > 1 && S[0].r === S.at(-1).r) { const e = S.pop(); S[0].w = (S[0].w * S[0].l + e.w * e.l) / (S[0].l + e.l); S[0].l += e.l; S[0].x0 = e.x0; S[0].y0 = e.y0; }
    if (S.length < 4) return null;
    // Lage jeder Wand aus genau den Punkten nachrechnen, die auf ihrem Stück liegen
    for (const e of S) { const q = e.r % 2, soll = q ? V[e.y0] : U[e.x0], a = q ? U[e.x0] : V[e.y0], b = a + (e.r === 3 || e.r === 0 ? e.l : -e.l), L = A[[2, 3, 0, 1][e.r]].filter((p) => Math.abs(p[0] - soll) < .16 && p[1] > Math.min(a, b) - .02 && p[1] < Math.max(a, b) + .02); e.wert = L.length > 15 ? median(L) : soll; e.streu = L.length > 15 ? median(L.map((p) => [Math.abs(p[0] - e.wert), 0, p[2]])) : 1; }
    const p = S.map((e, i) => { const v = S[(i + S.length - 1) % S.length], x = e.r % 2 ? v.wert : e.wert, y = e.r % 2 ? e.wert : v.wert; return [x * c - y * s, x * s + y * c]; });
    const alle = [...W, ...duenn(this.decke.filter((q) => Math.abs(q[2] - boden - decke) < .12), 7000)].map((q) => [...dreh(q[0], q[1]), q[2] - boden, ...dreh(q[6], q[7]), q[8] - boden]);
    const leck = (e) => { // Blicke, die oberhalb der Türen durch die Wandlinie gehen: Dort ist keine Wand, der Raum geht weiter
      const q = e.r % 2, a = q ? U[e.x0] : V[e.y0], b = a + (e.r === 3 || e.r === 0 ? e.l : -e.l), u = Math.min(a, b) + .1, o = Math.max(a, b) - .1, aus = e.r < 2 ? 1 : -1, F = new Map();
      for (const s of alle) { const d = aus * (s[q ? 1 : 0] - e.wert); if (d < .25 || d > 2) continue; const v = aus * (e.wert - s[q ? 4 : 3]); if (v <= 0) continue; const f = v / (v + d), x = s[q ? 3 : 4] + (s[q ? 0 : 1] - s[q ? 3 : 4]) * f; if (x > u && x < o && s[5] + (s[2] - s[5]) * f > unten) { const k = Math.floor(x / .1); F.set(k, (F.get(k) ?? 0) + 1); } }
      const T = new Map(); for (const p of A[[2, 3, 0, 1][e.r]]) if (Math.abs(p[0] - e.wert) < .15) { const k = Math.floor(p[1] / .1); T.set(k, (T.get(k) ?? 0) + 1); }
      return [...F].filter(([k, n]) => n > 2 && n > .5 * (T.get(k) ?? 0)).length > 2; }; // einzelne Ausreißer durch eine gut belegte Wand zählen nicht
    const reicht = (e) => { // an beiden Ecken belegt? Eine Lücke in der Mitte ist meist nur ein hoher Schrank
      const q = e.r % 2, a = q ? U[e.x0] : V[e.y0], b = a + (e.r === 3 || e.r === 0 ? e.l : -e.l), u = Math.min(a, b), o = Math.max(a, b), rand = Math.min(.35, (o - u) * .4); let l = 0, h = 0; for (const p of A[[2, 3, 0, 1][e.r]]) if (Math.abs(p[0] - e.wert) < .12) { if (p[1] > u && p[1] < u + rand) l++; if (p[1] < o && p[1] > o - rand) h++; } return l > 4 && h > 4; };
    return { p, sicher: S.map((e) => e.w > .4 && e.streu < .05 && !leck(e)), dicht: S.every(reicht), boden, decke };
  }
  nichts(grund) { this.grund = grund; return null; }
  feinwinkel(W, w0) { // Winkel mit den schärfsten Wandlinien
    const T = W.length > 3000 ? W.filter((_, i) => i % Math.ceil(W.length / 3000) === 0) : W; let best = w0, m = 0;
    for (let k = -12; k <= 12; k++) { const w = w0 + k * .005, c = Math.cos(w), s = Math.sin(w), H = new Map(); for (const q of T) { const quer = Math.abs(q[3] * c + q[4] * s) > .7, v = Math.round((quer ? q[0] * c + q[1] * s : -q[0] * s + q[1] * c) / .02) * 2 + (quer ? 1 : 0); H.set(v, (H.get(v) ?? 0) + q[5]); } let g = 0; for (const v of H.values()) g += v * v; if (g > m) { m = g; best = w; } } return best;
  }
}
function median(L) { const S = [...L].sort((a, b) => a[0] - b[0]), g = S.reduce((s, q) => s + q[2], 0) / 2; let s = 0; for (const q of S) if ((s += q[2]) >= g) return q[0]; return S[0]?.[0]; }
function gipfel(L) { // Lagen, an denen eine Wand auf mindestens 30 cm Länge zu sehen ist
  const H = new Map(); for (const q of L) { const i = Math.round(q[0] / .02); H.set(i, (H.get(i) ?? 0) + q[2]); } const glatt = new Map(); for (const i of H.keys()) for (let k = -2; k <= 2; k++) if (!glatt.has(i + k)) { let s = 0; for (let j = -3; j <= 3; j++) s += (H.get(i + k + j) ?? 0) * Math.exp((-j * j) / 4); glatt.set(i + k, s); }
  const E = []; for (const [i] of [...glatt].sort((a, b) => b[1] - a[1])) {
    const v = i * .02; if (E.some((e) => Math.abs(e.v - v) < .14)) continue;
    const F = new Set(); for (const q of L) if (Math.abs(q[0] - v) < .06) F.add(Math.floor(q[1] / .1)); if (F.size < 3) continue;
    // Rauschen macht aus einer Wand mehrere Linien: Belegt eine stärkere Linie daneben dieselbe Strecke, ist es dieselbe Wand. Ein echter Versatz belegt eine andere.
    const nah = E.find((e) => { if (Math.abs(e.v - v) > .32) return false; let n = 0; for (const k of F) if (e.F.has(k)) n++; return n > F.size * .5; });
    if (nah) { nah.weit = Math.max(nah.weit, Math.abs(nah.v - v) + .06); continue; }
    E.push({ v, F, weit: .1 }); if (E.length > 9) break;
  }
  return E.map((e) => { const N = L.filter((q) => Math.abs(q[0] - e.v) < e.weit && e.F.has(Math.floor(q[1] / .1))), K = [...new Set(N.map((q) => Math.floor(q[1] / .1)))].sort((a, b) => a - b), enden = []; K.forEach((k, i) => { if (!i || k - K[i - 1] > 4) enden.push(k * .1); if (i === K.length - 1 || K[i + 1] - k > 4) enden.push((k + 1) * .1); }); return { v: N.length ? median(N) : e.v, enden }; });
}
