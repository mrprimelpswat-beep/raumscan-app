// Beweisprüfung des Umrisses: Jede Wand braucht gemessene Punkte, und jede Fläche unter der Decke muss zu einer Wand gehören.
// So fallen schmale Schächte, Vorbauten und erfundene Knicke auf. Der Umriss wird schrittweise verbessert, bis er die Messung am besten erklärt.
const FEIN = .05, NAH = .045;
const art = (nx, ny) => (Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 0 : 2) : ny > 0 ? 1 : 3); // Normale +u, +v, −u, −v, zeigt in den Raum
/** W: Wandpunkte [x, y, Höhe über dem Boden, nx, ny, Kamera x, y, Höhe]; p: rechtwinkliger Umriss gegen den Uhrzeiger; h: Raumhöhe */
export class Belege {
  constructor(W, p, h) {
    let best = 0, wi = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best) { best = l; wi = Math.atan2(b[1] - a[1], b[0] - a[0]); } });
    this.c = Math.cos(wi); this.s = Math.sin(wi); this.h = h; this.oben = Math.max(h - .42, Math.min(2.12, h - .22)); this.P = [];
    for (const q of W) { if (q[2] < .3 || q[2] > h - .02) continue; const [x, y] = this.hin(q[0], q[1]), [a, b] = this.hin(q[3], q[4]); if (Math.max(Math.abs(a), Math.abs(b)) < .88) continue; const k = art(a, b), [ox, oy] = this.hin(q[5], q[6]); this.P.push(k % 2 ? [k, y, x, q[2], x, y, ox, oy, q[7]] : [k, x, y, q[2], x, y, ox, oy, q[7]]); }
    this.stufe = Math.max(1, Math.ceil(this.P.length / 14000)); if (this.stufe > 1) this.P = this.P.filter((q, i) => q[3] > this.oben || i % this.stufe === 0);
    this.hoch = this.P.filter((q) => q[3] > this.oben); this.gruppen = this.flaechen();
  }
  hin(x, y) { return [x * this.c + y * this.s, -x * this.s + y * this.c]; }
  her([x, y]) { return [x * this.c - y * this.s, x * this.s + y * this.c]; }
  /** Zusammenhängende senkrechte Flächen dicht unter der Decke: { k, v: Lage, a, b: von bis, n } */
  flaechen() {
    const G = []; for (let k = 0; k < 4; k++) {
      let L = this.hoch.filter((q) => q[0] === k); while (L.length > 5) {
        const H = new Map(); for (const q of L) { const i = Math.round(q[1] / .02); H.set(i, (H.get(i) ?? 0) + 1); } let b = 0, m = 0; for (const i of H.keys()) { const s = (H.get(i - 1) ?? 0) + H.get(i) + (H.get(i + 1) ?? 0); if (s > m) { m = s; b = i; } } if (m < 6) break;
        const da = L.filter((q) => Math.abs(q[1] - b * .02) < .05); L = L.filter((q) => Math.abs(q[1] - b * .02) >= .05); da.sort((x, y) => x[2] - y[2]); let g = [];
        for (const q of [...da, null]) { if (g.length && (!q || q[2] - g.at(-1)[2] > .16)) { const V = g.map((x) => x[1]).sort((x, y) => x - y), T = g.map((x) => x[2]), Z = g.map((x) => x[3]), a = T[Math.min(1, T.length - 1)], e = T[Math.max(0, T.length - 2)]; if (g.length > 7 && e - a > .06 && Math.max(...Z) - Math.min(...Z) > .1) G.push({ k, v: V[V.length >> 1], a, b: e, n: g.length }); g = []; } if (q) g.push(q); }
      } } return G;
  }
  kanten(p) { return p.map((a, i) => { const b = p[(i + 1) % p.length], quer = Math.abs(b[0] - a[0]) < Math.abs(b[1] - a[1]), vor = quer ? Math.sign(b[1] - a[1]) : Math.sign(b[0] - a[0]), k = quer ? (vor > 0 ? 2 : 0) : vor > 0 ? 1 : 3, t0 = quer ? a[1] : a[0], t1 = quer ? b[1] : b[0]; return { k, v: quer ? a[0] : a[1], a: Math.min(t0, t1), b: Math.max(t0, t1), vor }; }); }
  /** Fehlerpunkte eines Umrisses in Metern: unbelegte Wand, unerklärte Fläche, durchbrochene Wand, dazu ein Preis je Ecke. */
  wert(p, voll = false) {
    const K = this.kanten(p), S = K.map((e) => new Set()), D = K.map(() => new Map()); for (const e of K) e.w = Math.max(1, Math.round((e.b - e.a) / FEIN));
    for (const q of this.P) for (let i = 0; i < K.length; i++) { const e = K[i]; if (q[0] === e.k && Math.abs(q[1] - e.v) < NAH && q[2] > e.a && q[2] < e.b) S[i].add(Math.min(e.w - 1, Math.floor((q[2] - e.a) / FEIN))); }
    const aus = (e) => (e.k === 0 || e.k === 1 ? -1 : 1); // Richtung aus dem Raum hinaus
    for (const q of this.hoch) for (let i = 0; i < K.length; i++) { const e = K[i], quer = e.k % 2 === 0, z = quer ? q[4] : q[5], o = quer ? q[6] : q[7], d = aus(e) * (z - e.v), f = aus(e) * (e.v - o); if (d < .1 || f < .1) continue; const t = f / (f + d), w = (quer ? q[7] : q[6]) + ((quer ? q[5] : q[4]) - (quer ? q[7] : q[6])) * t; if (w < e.a + .04 || w > e.b - .04 || q[8] + (q[3] - q[8]) * t < this.oben) continue; const c = Math.floor((w - e.a) / FEIN); D[i].set(c, (D[i].get(c) ?? 0) + 1); }
    let s = (p.length - 4) * .055; const leer = [], frei = [], durch = [];
    K.forEach((e, i) => { const l = e.b - e.a, da = S[i].size / e.w, fehlt = l * (1 - Math.min(1, da)); s += .35 * fehlt + (da < .3 && !(l < .7 && K[(i + 1) % K.length].k === K[(i + K.length - 1) % K.length].k) ? .25 + .2 * Math.min(1, l) : 0); if (l < .07) s += .3; const L = [...D[i]].filter(([, n]) => n > 1).length * FEIN; if (L > .12) s += L; if (voll) { leer.push({ da, S: S[i], w: e.w, l }); durch.push(L); } });
    for (const g of this.gruppen) { let off = 0; const n = Math.max(1, Math.round((g.b - g.a) / FEIN)); for (let j = 0; j < n; j++) { const t = g.a + (j + .5) * (g.b - g.a) / n; if (!K.some((e) => e.k === g.k && Math.abs(e.v - g.v) < .06 && t > e.a - .06 && t < e.b + .06)) off += (g.b - g.a) / n; } if (off < .06) continue;
      const x = g.k % 2 ? [(g.a + g.b) / 2, g.v] : [g.v, (g.a + g.b) / 2]; const innen = drin(p, x[0], x[1]); if (innen) s += .35 + .9 * off; else s += .1 * off; if (voll && innen) frei.push({ ...g, off, x }); }
    return voll ? { s, K, leer, frei, durch } : s;
  }
  /** Was ist belegt, was nicht? ecken: beide Wände bis auf 30 cm an die Ecke gesehen; stellen: Orte im Plan, die noch einmal gescannt werden müssen */
  pruefe(p0) {
    const p = p0.map((q) => this.hin(q[0], q[1])), n = p.length, e = this.wert(p, true), R = Math.round(.3 / FEIN), nah = (i, ende) => { const { S, w } = e.leer[i], vorn = (e.K[i].vor > 0) !== ende, m = Math.min(R, Math.ceil(w / 2)); let z = 0; for (let j = 0; j < m; j++) if (S.has(vorn ? j : w - 1 - j)) z++; return z >= Math.min(2, m); };
    const ecken = p.map((_, i) => nah((i + n - 1) % n, true) && nah(i, false)), stellen = [], her = (x) => this.her(x);
    ecken.forEach((da, i) => { if (!da) stellen.push({ art: "ecke", nr: i, x: her(p[i]), text: `Die Ecke zwischen Wand ${((i + n - 1) % n) + 1} und Wand ${i + 1} ist nicht richtig zu sehen.` }); });
    e.leer.forEach((x, i) => { if (x.da < .3 && x.l > .3) stellen.push({ art: "wand", nr: i, x: her([(p[i][0] + p[(i + 1) % n][0]) / 2, (p[i][1] + p[(i + 1) % n][1]) / 2]), text: `Wand ${i + 1} ist kaum gemessen.` }); });
    e.durch.forEach((l, i) => { if (l > .25) stellen.push({ art: "tiefer", nr: i, x: her([(p[i][0] + p[(i + 1) % n][0]) / 2, (p[i][1] + p[(i + 1) % n][1]) / 2]), text: `Hinter Wand ${i + 1} geht der Raum weiter, auf etwa ${Math.round(l * 100)} cm Breite. Vielleicht eine Nische, oder ein Schrank verdeckt die Wand.` }); });
    e.frei.forEach((g) => { const d = (j) => { const q = e.K[j]; return q.k !== g.k ? 9 : Math.abs(q.v - g.v) + Math.max(0, q.a - g.b, g.a - q.b); }, nr = e.K.reduce((b, _, i) => (d(i) < d(b) ? i : b), 0); stellen.push({ art: "flaeche", nr, x: her(g.x), text: `Vor Wand ${nr + 1} steht etwas bis unter die Decke, ${Math.round((g.b - g.a) * 100)} cm breit. Vielleicht ein Schacht oder ein Pfeiler.` }); });
    return { ecken, stellen, waende: e.leer.map((x) => x.da), durch: e.durch };
  }
  /** Nachbarn eines Umrisses: Absatz weglassen, Absatz an eine unerklärte Fläche legen, Vorbau in der Ecke oder in der Wand einsetzen */
  nachbarn(p) {
    const K = this.kanten(p), n = p.length, L = [], bau = (V) => { const q = ecken(V.map((e) => ({ k: e.k, v: e.v }))); if (q) L.push(q); };
    for (let i = 0; i < n && n > 4; i++) { const j = (i + 2) % n; if (K[i].k !== K[j].k) continue; for (const v of [K[i].v, K[j].v]) { const V = K.map((e) => ({ ...e })); V[i].v = v; V.splice((i + 1) % n, 1); const m = V.findIndex((e, x) => e.k === V[(x + 1) % V.length].k); if (m < 0) continue; V[(m + 1) % V.length].v = v; V.splice(m, 1); bau(V); } }
    for (const g of this.gruppen) { K.forEach((e, i) => {
      if (Math.abs(e.v - g.v) < .06 && e.k === g.k) return; const s = e.k === 0 || e.k === 1 ? 1 : -1; if (e.k !== g.k) return;
      if (Math.abs(e.v - g.v) < .5 && g.a > e.a - .1 && g.b < e.b + .1 && (g.b - g.a > .5 * (e.b - e.a) || e.b - e.a < .4)) bau(K.map((x, y) => (y === i ? { ...x, v: g.v } : x))); // ganze Wand verschieben
      const tief = s * (g.v - e.v), hinten = tief < 0; if (Math.abs(tief) < .05 || tief < -.9 || g.a < e.a - .12 || g.b > e.b + .12) return; const seite = (t, k) => { let best = t, ab = .13; for (const q of this.gruppen) if (q.k === k && Math.abs(q.v - t) < ab) { ab = Math.abs(q.v - t); best = q.v; } return best; };
      const quer = e.k % 2 === 0, kA = quer ? 3 : 2, kB = quer ? 1 : 0, kLo = hinten ? kB : kA, kHi = hinten ? kA : kB, lo = seite(g.a, kLo), hi = seite(g.b, kHi), anLo = g.a - e.a < .22, anHi = e.b - g.b < .22, vorn = { k: e.k, v: g.v }, A = { k: kLo, v: lo }, B = { k: kHi, v: hi }, plus = e.vor > 0, setz = (...N) => { const V = K.map((x) => ({ ...x })); V.splice(i, 1, ...N); bau(V); };
      if (anLo) setz(...(plus ? [vorn, B, { ...e }] : [{ ...e }, B, vorn])); if (anHi) setz(...(plus ? [{ ...e }, A, vorn] : [vorn, A, { ...e }])); if (!anLo || !anHi) setz(...(plus ? [{ ...e }, A, vorn, B, { ...e }] : [{ ...e }, B, vorn, A, { ...e }]));
    }); }
    return L;
  }
  /** Umriss verbessern, solange er die Messung besser erklärt */
  verbessere(p0) {
    let p = p0.map((q) => this.hin(q[0], q[1])); const K = this.kanten(p); p = ecken(K.map((e) => ({ k: e.k, v: e.v }))) ?? p; let s = this.wert(p);
    for (let r = 0; r < 14; r++) { let b = null, m = s - .02; for (const q of this.nachbarn(p)) { const w = this.wert(q); if (w < m) { m = w; b = q; } } if (!b) break; p = b; s = m; } return { p: p.map((q) => this.her(q)), s };
  }
}
const drin = (p, x, y) => { let j = false; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) j = !j; }); return j; };
/** Aus Wandlinien im Umlauf die Ecken; null, wenn daraus kein sauberer Umriss wird */
function ecken(V) {
  const n = V.length; if (n < 4 || n % 2) return null; for (let i = 0; i < n; i++) if (V[i].k % 2 === V[(i + 1) % n].k % 2) return null;
  const p = V.map((e, i) => { const v = V[(i + n - 1) % n]; return e.k % 2 ? [v.v, e.v] : [e.v, v.v]; });
  for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n], d = V[i].k === 0 ? a[1] - b[1] : V[i].k === 2 ? b[1] - a[1] : V[i].k === 1 ? b[0] - a[0] : a[0] - b[0]; if (d < .04) return null; } // Umlaufsinn und Länge
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; const a = p[i], b = p[(i + 1) % n], c = p[j], d = p[(j + 1) % n], x0 = Math.max(Math.min(a[0], b[0]), Math.min(c[0], d[0])), x1 = Math.min(Math.max(a[0], b[0]), Math.max(c[0], d[0])), y0 = Math.max(Math.min(a[1], b[1]), Math.min(c[1], d[1])), y1 = Math.min(Math.max(a[1], b[1]), Math.max(c[1], d[1])); if (x0 <= x1 && y0 <= y1) return null; } return p;
}
