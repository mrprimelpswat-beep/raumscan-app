// Raumscan auswerten: Messpunkte begradigen, Kontrollmaße einrechnen, daraus Wände, Türen und Fenster machen. Meter, y = Norden.
// Dieselbe Datei läuft auf dem Handy (Vorschau) und am PC (Übernahme ins Zeichenbrett).
/** Möbel mit üblicher Höhe in Metern; Breite und Tiefe kommen aus dem Scan. */
export const MOEBEL = { Bett: .5, Sofa: .8, Sessel: .8, Tisch: .75, Stuhl: .9, Schreibtisch: .75, Schrank: 2.1, Regal: 1.9, Kommode: .9, Küchenzeile: .9, Kühlschrank: 1.8, Waschmaschine: .85, Waschtisch: .85, Badewanne: .55, WC: .4, Anderes: 1 };
const STAERKEN = [.115, .175, .24, .3, .365], TUEREN = [.635, .76, .885, 1.01, 1.135, 1.26];
const naechst = (v, L, tol) => { const n = L.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)); return Math.abs(n - v) <= tol ? n : null; };
const minus = (a, b) => [a[0] - b[0], a[1] - b[1]], punkt = (a, b) => a[0] * b[0] + a[1] * b[1], kreuz = (a, b) => a[0] * b[1] - a[1] * b[0];
export const inhalt = (p) => p.reduce((s, a, i) => s + kreuz(a, p[(i + 1) % p.length]), 0) / 2;
const kante = (p, i) => { const a = p[i], b = p[(i + 1) % p.length], d = minus(b, a), l = Math.hypot(...d) || 1e-9, r = [d[0] / l, d[1] / l]; return { a, b, l, r, n: [r[1], -r[0]] }; }; // n zeigt nach außen (Umlauf gegen den Uhrzeiger)
export const laenge = (p, i) => kante(p, i).l;

/** Raum gegen den Uhrzeigersinn ordnen; Maße und Öffnungen bleiben an ihrer Wand. */
export function ordne(r) {
  if (inhalt(r.p) >= 0) return r;
  const n = r.p.length, k = (i) => (2 * n - 2 - i) % n;
  return { ...r, p: [...r.p].reverse(), mess: Object.fromEntries(Object.entries(r.mess ?? {}).map(([i, m]) => [k(+i), m])), oeff: (r.oeff ?? []).map((o) => ({ ...o, k: k(o.k) })) };
}

function loese(n, zeilen) { // kleinste Quadrate über Normalgleichungen; zeilen: [[index, faktor]…], soll, sigma
  const A = Array.from({ length: n }, () => new Float64Array(n + 1));
  for (const [t, soll, sigma] of zeilen) { const g = 1 / sigma ** 2; for (const [i, a] of t) { for (const [j, b] of t) A[i][j] += g * a * b; A[i][n] += g * a * soll; } }
  for (let i = 0; i < n; i++) {
    let m = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j;
    [A[i], A[m]] = [A[m], A[i]];
    for (let j = i + 1; j < n; j++) { const f = A[j][i] / A[i][i]; if (f) for (let k = i; k <= n; k++) A[j][k] -= f * A[i][k]; }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = A[i][n]; for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
  return x;
}

/** Punkte entzerren: Drift verteilen, rechtwinklig ausrichten, gemessene Maße exakt einhalten, Räume aneinander anpassen. */
export function entzerre(scan) {
  const drift = (q) => (scan.runde?.weg ? [q[0] - (scan.runde.dx * Math.min(q[2] ?? 0, scan.runde.weg)) / scan.runde.weg, q[1] - (scan.runde.dy * Math.min(q[2] ?? 0, scan.runde.weg)) / scan.runde.weg] : [q[0], q[1]]);
  const R = (scan.raeume ?? []).filter((r) => r.p?.length > 2).map(ordne).map((r) => ({ lidar: !!r.lidar, farben: r.farben, stoffe: r.stoffe, offen: r.offen, name: r.name || "Raum", h: r.h || 2.5, mess: r.mess ?? {}, p: r.p.map(drift), oeff: (r.oeff ?? []).map((o) => ({ ...o, a: drift(o.a), b: drift(o.b) })), moebel: (r.moebel ?? []).map((m) => ({ ...m, a: drift(m.a), b: drift(m.b), c: m.c && drift(m.c) })) }));
  if (!R.length) return [];
  const viertel = (w) => w - Math.round(w / (Math.PI / 2)) * (Math.PI / 2), alle = R.flatMap((r) => r.p.map((_, i) => { const e = kante(r.p, i); return [Math.atan2(e.r[1], e.r[0]), e.l]; }));
  const nahe = (w) => alle.filter(([v]) => Math.abs(viertel(v - w)) < .14), stimmen = (w) => nahe(w).reduce((s, [v, l]) => s + l * (1 - Math.abs(viertel(v - w))), 0);
  let w = alle.reduce((b, [v]) => (stimmen(v) > stimmen(b) + 1e-9 ? v : b), alle[0][0]);
  w = viertel(w + nahe(w).reduce((s, [v, l]) => s + viertel(v - w) * l, 0) / nahe(w).reduce((s, [, l]) => s + l, 0));
  const c = Math.cos(-w), s = Math.sin(-w), dreh = (q) => [q[0] * c - q[1] * s, q[0] * s + q[1] * c];
  for (const r of R) { r.p = r.p.map(dreh); r.roh = r.p; r.oeff.forEach((o) => { o.a = dreh(o.a); o.b = dreh(o.b); }); r.moebel.forEach((m) => { for (const k of "abc") if (m[k]) m[k] = dreh(m[k]); }); }

  // Unbekannte: x und y je Ecke; senkrechte Wände teilen sich x, waagerechte y
  const nr = []; R.forEach((r, ri) => r.p.forEach((_, i) => nr.push([ri, i]))); const N = nr.length, von = new Map(nr.map(([a, b], i) => [a + "/" + b, i])), eltern = Array.from({ length: 2 * N }, (_, i) => i);
  const kopf = (i) => { while (eltern[i] !== i) i = eltern[i]; return i; };
  R.forEach((r, ri) => { r.art = r.p.map((_, i) => { const e = kante(r.p, i), a = viertel(Math.atan2(e.r[1], e.r[0])), j = (i + 1) % r.p.length; if (Math.abs(a) > (r.lidar ? Math.max(.012, .02 / e.l) : .14)) return "s"; const q = Math.abs(e.r[0]) < .5 ? 0 : 1; eltern[kopf(2 * von.get(ri + "/" + i) + q)] = kopf(2 * von.get(ri + "/" + j) + q); return q ? "y" : "x"; }); });
  const stelle = new Map(); for (let i = 0; i < 2 * N; i++) if (kopf(i) === i) stelle.set(i, stelle.size);
  const v = (ri, i, q) => stelle.get(kopf(2 * von.get(ri + "/" + i) + q)), zeilen = [];
  R.forEach((r, ri) => r.p.forEach((q, i) => {
    const genau = r.lidar ? .008 : .03; zeilen.push([[[v(ri, i, 0), 1]], q[0], genau], [[[v(ri, i, 1), 1]], q[1], genau]);
    const j = (i + 1) % r.p.length, e = kante(r.p, i), m = r.mess[i] || (r.lidar && e.l); if (!(m > 0)) return;
    const t = r.art[i] === "x" ? [[1, Math.sign(e.r[1])]] : r.art[i] === "y" ? [[0, Math.sign(e.r[0])]] : [[0, e.r[0]], [1, e.r[1]]];
    zeilen.push([t.flatMap(([a, f]) => [[v(ri, j, a), f], [v(ri, i, a), -f]]), m, r.mess[i] ? .0005 : .003]);
  }));
  const setze = (x) => R.forEach((r, ri) => { r.p = r.p.map((_, i) => [x[v(ri, i, 0)], x[v(ri, i, 1)]]); });
  setze(loese(stelle.size, zeilen));
  // Zweiter Durchgang: Wandstärken zwischen Räumen auf übliche Maße, fluchtende Wände auf eine Linie
  const extra = [];
  R.forEach((r, ri) => r.p.forEach((_, i) => { if (r.art[i] === "s") return; const e = kante(r.p, i), q = r.art[i] === "x" ? 0 : 1;
    R.forEach((t, ti) => { if (ti > ri) t.p.forEach((_, j) => { if (t.art[j] !== r.art[i]) return; const f = kante(t.p, j), ab = punkt(minus(f.a, e.a), e.n), [u, o] = spanne(e, f), sinn = Math.sign(e.n[q]);
      if (punkt(e.n, f.n) < 0 && ab > .03 && ab < .6 && o - u > .3) { const fest = scan.waende?.[ri + "-" + ti], d = fest || naechst(ab, STAERKEN, r.lidar && t.lidar ? .02 : .06); if (d) extra.push([[[v(ti, j, q), sinn], [v(ri, i, q), -sinn]], d, fest ? .0005 : .004]); }
      else if (punkt(e.n, f.n) > 0 && Math.abs(ab) < .07 && u - o < .7) extra.push([[[v(ti, j, q), 1], [v(ri, i, q), -1]], 0, .004]); }); }); }));
  if (extra.length) setze(loese(stelle.size, [...zeilen, ...extra]));
  for (const r of R) for (const o of r.oeff) { // Öffnungen auf die korrigierte Wand übertragen
    const alt = kante(r.roh, o.k), neu = kante(r.p, o.k), t = [o.a, o.b].map((q) => punkt(minus(q, alt.a), alt.r)).sort((a, b) => a - b);
    const b = o.br || (o.art === "tuer" && naechst(t[1] - t[0], TUEREN, .05)) || Math.round((t[1] - t[0]) * 100) / 100;
    o.breite = Math.min(Math.max(b, .3), neu.l - .02); o.mitte = Math.min(Math.max(((t[0] + t[1]) / 2 / alt.l) * neu.l, o.breite / 2 + .01), neu.l - o.breite / 2 - .01);
  }
  for (const r of R) r.moebel = r.moebel.map((m) => stelle_moebel(r, m)).filter(Boolean);
  return R;
}
/** Abstand von q in Richtung n bis zur nächsten Wand. */
export function bisWand(p, q, n) { let best = Infinity; p.forEach((_, i) => { const e = kante(p, i), x = kreuz(n, e.r); if (Math.abs(x) < 1e-6) return; const w = minus(e.a, q), t = kreuz(w, e.r) / x, u = kreuz(w, n) / x; if (t > -.15 && u > -.01 && u < e.l + .01 && t < best) best = t; }); return best; }
/** Vorderkante a–b und Tiefe (Punkt c oder bis zur Wand) werden ein Rechteck, das an den Wänden ausgerichtet ist und nicht hineinragt. */
function stelle_moebel(r, m) {
  const f = (q) => q && [0, 1].map((k) => { const A = r.roh.map((p) => p[k]), B = r.p.map((p) => p[k]), a = Math.min(...A), b = Math.min(...B); return b + ((q[k] - a) * (Math.max(...B) - b)) / (Math.max(...A) - a || 1); }), a = f(m.a), b = f(m.b), c = f(m.c);
  let u = minus(b, a), l = Math.hypot(...u); if (l < .15) return null; u = [u[0] / l, u[1] / l];
  for (const w of r.p.map((_, i) => kante(r.p, i).r)) for (const v of [w, [-w[0], -w[1]], [w[1], -w[0]], [-w[1], w[0]]]) if (punkt(u, v) > .97) u = v; // bis 14° schief: an der Wand ausrichten
  l = Math.abs(punkt(minus(b, a), u)); const mi = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let n = [-u[1], u[0]], t;
  if (c) { t = punkt(minus(c, mi), n); if (t < 0) { u = [-u[0], -u[1]]; n = [-n[0], -n[1]]; t = -t; } const w = bisWand(r.p, mi, n); if (Math.abs(w - t) < .1) { if (!m.hm) t = w; else if (w < t + .02) { mi[0] += n[0] * (w - t); mi[1] += n[1] * (w - t); } } } // gemessene Möbel behalten ihr Maß und werden nur an die Wand gerückt
  else { const v = bisWand(r.p, mi, n), h = bisWand(r.p, mi, [-n[0], -n[1]]); if (h < v) { u = [-u[0], -u[1]]; n = [-n[0], -n[1]]; } t = Math.min(v, h); }
  if (!(t > .1 && t < 4)) return null;
  const q = [mi[0] + (n[0] * t) / 2, mi[1] + (n[1] * t) / 2];
  for (const s of [1, -1]) { const v = [u[0] * s, u[1] * s], frei = bisWand(r.p, q, v) - l / 2; if (frei < (m.hm ? .02 : .06) && frei > -.15) { q[0] += v[0] * frei; q[1] += v[1] * frei; } } // seitlich bündig
  return { art: m.art, x: q[0], y: q[1], b: Math.round(l * 100) / 100, t: Math.round(t * 100) / 100, w: Math.round((Math.atan2(u[1], u[0]) * 1800) / Math.PI) / 10, hm: m.hm, netz: m.netz };
}
function spanne(e, f) { const t = [f.a, f.b].map((q) => punkt(minus(q, e.a), e.r)); return [Math.max(0, Math.min(...t)), Math.min(e.l, Math.max(...t))]; }

function umriss(raeume, d) { // Räume um die Außenwandstärke vergrößern und zu einer Kontur vereinen
  const P = raeume.map((r) => { const p = r.p.filter((q, i) => { const a = kante(r.p, (i + r.p.length - 1) % r.p.length), b = kante(r.p, i); return Math.abs(kreuz(a.r, b.r)) > .01; }); return p.map((q, i) => { const a = kante(p, (i + p.length - 1) % p.length), b = kante(p, i), k = 1 + punkt(a.n, b.n); return k < .2 ? [q[0] + b.n[0] * d, q[1] + b.n[1] * d] : [q[0] + ((a.n[0] + b.n[0]) * d) / k, q[1] + ((a.n[1] + b.n[1]) * d) / k]; }).map((q) => q.map((v) => Math.round(v * 1e4) / 1e4)); });
  for (const q of [0, 1]) { // Versätze unter 2,5 cm sind Messrauschen: auf eine Linie bringen
    const L = P.flat().sort((a, b) => a[q] - b[q]); let g = [];
    for (const e of [...L, null]) { if (g.length && (!e || e[q] - g[0][q] > .025)) { const m = Math.round((g.reduce((s, x) => s + x[q], 0) / g.length) * 1e4) / 1e4; for (const x of g) x[q] = m; g = []; } if (e) g.push(e); }
  }
  const K = P.flatMap((p, i) => p.map((_, j) => ({ ...kante(p, j), i }))), stuecke = new Map(), s = (q) => q.map((v) => Math.round(v * 1e4)).join(";");
  const drin = (q, p) => { let j = false; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; if (a[1] > q[1] !== b[1] > q[1] && q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0]) j = !j; }); return j; };
  for (const e of K) {
    const t = [0, e.l];
    for (const f of K) if (f.i !== e.i) { const x = kreuz(e.r, f.r), w = minus(f.a, e.a); if (Math.abs(x) > 1e-6) { const u = kreuz(w, f.r) / x, o = kreuz(w, e.r) / x; if (u > 0 && u < e.l && o > -1e-4 && o < f.l + 1e-4) t.push(u); } else if (Math.abs(kreuz(w, e.r)) < 3e-4) for (const q of [f.a, f.b]) { const u = punkt(minus(q, e.a), e.r); if (u > 0 && u < e.l) t.push(u); } }
    t.sort((a, b) => a - b);
    for (let i = 1; i < t.length; i++) if (t[i] - t[i - 1] > 3e-4) {
      const pt = (u) => [e.a[0] + e.r[0] * u, e.a[1] + e.r[1] * u], a = pt(t[i - 1]), b = pt(t[i]), m = pt((t[i] + t[i - 1]) / 2), aussen = [m[0] + e.n[0] * 5e-4, m[1] + e.n[1] * 5e-4];
      if (!P.some((p, k) => k !== e.i && drin(aussen, p))) stuecke.set(s(a) + ">" + s(b), { a, b });
    }
  }
  const ab = new Map(); for (const k of stuecke.values()) (ab.get(s(k.a)) ?? ab.set(s(k.a), []).get(s(k.a))).push(k);
  const ringe = [];
  while (ab.size) { const ring = []; let k = [...ab.values()][0][0]; const start = s(k.a);
    while (k) { const L = ab.get(s(k.a)); L.splice(L.indexOf(k), 1); if (!L.length) ab.delete(s(k.a)); ring.push(k.a); if (s(k.b) === start) break; const w = ab.get(s(k.b)) ?? [], r = minus(k.b, k.a); k = w.reduce((x, y) => (!x || Math.atan2(kreuz(r, minus(y.b, y.a)), punkt(r, minus(y.b, y.a))) < Math.atan2(kreuz(r, minus(x.b, x.a)), punkt(r, minus(x.b, x.a))) ? y : x), null); if (!k) ring.length = 0; }
    if (ring.length > 2) ringe.push(ring); }
  ringe.sort((a, b) => inhalt(b) - inhalt(a));
  let p = ringe[0] ?? P[0];
  for (let i = 0; i < p.length && p.length > 4; i++) { // winzige Versätze und gerade Zwischenpunkte entfernen
    const n = p.length, vor = kante(p, (i + n - 1) % n), e = kante(p, i), nach = kante(p, (i + 1) % n);
    if (Math.abs(kreuz(vor.r, e.r)) < .003 && punkt(vor.r, e.r) > 0) { p = p.filter((_, j) => j !== i); i = -1; }
    else if (e.l < .04 && punkt(vor.r, nach.r) > .99) { const v = punkt(minus(e.b, e.a), nach.n), j = (i + 1) % n, k = (i + 2) % n; p = p.map((q, x) => (x === j || x === k ? [q[0] - nach.n[0] * v, q[1] - nach.n[1] * v] : q)).filter((_, x) => x !== i); i = -1; }
  }
  return { p, teile: ringe.filter((r) => inhalt(r) > 0).length };
}

/** Kleine Vorsprünge (Schacht, Pfeiler) werden eigene kurze Wandstücke, flache Nischen verschwinden in der Wand. Sonst bekäme die Außenwand Knicke, die kürzer sind als sie dick ist; Revit lehnt das ab. */
function vereinfache(r, D, hinweise) {
  const stuecke = [], G = Math.max(.6, D * 1.5); let weiter = true;
  while (weiter && r.p.length > 4) { weiter = false; const n = r.p.length, bogen = (i) => kreuz(kante(r.p, (i + n - 1) % n).r, kante(r.p, i % n).r), frei = (...K) => K.every((k) => !r.oeff.some((o) => o.k === k % n));
    // weg: Ecken, die entfallen; neu: Ersatzecke; wandNeu: alte Wand → [neue Wand, Verschiebung entlang der Wand]
    const ersetze = (i, zahl, ecke) => { const alt = r.p, P = [], K = new Map(); for (let k = 0; k < n; k++) { const q = (i + zahl + k) % n; if (k < n - zahl) { K.set(q, P.length); P.push(alt[q]); } } if (ecke) P.push(ecke); const vor = (i + n - 1) % n, neuVor = P.length - (ecke ? 2 : 1), mess = {}; for (const [k, m] of Object.entries(r.mess)) if (K.has(+k) && +k !== vor && +k !== (i + zahl - 1) % n) mess[K.get(+k)] = m;
      r.oeff = r.oeff.map((o) => { const e = kante(alt, o.k), m = [e.a[0] + e.r[0] * o.mitte, e.a[1] + e.r[1] * o.mitte], k = o.k === (i + zahl - 1) % n ? P.length - 1 : o.k === vor ? neuVor : K.get(o.k), f = kante(P, k); return { ...o, k, mitte: punkt(minus(m, f.a), f.r) }; }); r.p = P; r.mess = mess; weiter = true; };
    for (let i = 0; i < n && !weiter; i++) { const a = kante(r.p, i), b = kante(r.p, (i + 1) % n), c = kante(r.p, (i + 2) % n);
      if (a.l < G && b.l < G && Math.min(a.l, b.l) < D && bogen(i) > .9 && bogen(i + 1) < -.9 && bogen(i + 2) > .9 && frei(i, i + 1)) { // Vorsprung in der Ecke: drei Ecken werden eine
        const q = [a.a[0] + b.b[0] - a.b[0], a.a[1] + b.b[1] - a.b[1]], lang = a.l >= b.l; stuecke.push(lang ? [a.a[0] + b.r[0] * b.l / 2, a.a[1] + b.r[1] * b.l / 2, a.b[0] + b.r[0] * b.l / 2, a.b[1] + b.r[1] * b.l / 2, b.l] : [a.b[0] - a.r[0] * a.l / 2, a.b[1] - a.r[1] * a.l / 2, b.b[0] - a.r[0] * a.l / 2, b.b[1] - a.r[1] * a.l / 2, a.l]); ersetze(i, 3, q);
      } else if (a.l < D && Math.abs(a.l - c.l) < .06 && b.l < 1.5 && punkt(a.r, c.r) < -.98 && Math.abs(bogen(i)) > .9 && bogen(i) * bogen(i + 1) < 0 && bogen(i) * bogen(i + 3) > 0 && frei(i, i + 1, i + 2) && n > 7) { // Pfeiler oder flache Nische mitten in der Wand: vier Ecken fallen weg
        if (bogen(i) > 0) { const t = (a.l + c.l) / 2, w = [b.a[0] - a.r[0] * t / 2, b.a[1] - a.r[1] * t / 2, b.b[0] - a.r[0] * t / 2, b.b[1] - a.r[1] * t / 2, t]; stuecke.push(t > b.l ? [(a.a[0] + c.b[0]) / 2, (a.a[1] + c.b[1]) / 2, (b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2, b.l] : w); } else hinweise.push(`${r.name}: Eine Nische (${Math.round(b.l * 100)} cm breit, ${Math.round(a.l * 100)} cm tief) ist im Plan nicht gezeichnet.`); ersetze(i, 4, null); } } }
  return stuecke;
}
/** Aus dem Scan den Plan für Zeichenbrett und Revit machen. */
/** Gescannte Farben als Kürzel im Plan: „FAFAFA/8C5F3E“, leer wenn nichts gemessen ist */
const hex = (...F) => (F.some(Boolean) ? [F.map((f) => (f ? f.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase() : "")).join("/")] : []);
/** Wand und Boden mit erkanntem Material: „FAFAFA:putz/8C5F3E:dielen-140q#1a2b3c4d“, abweichende Wände mit ihren Enden hinter ~ */
const stoff = (f, s) => { const c = s?.farbe ?? f; return c ? hex(c)[0] + (s ? ":" + s.code + (s.bild ? "#" + s.bild : "") : "") : ""; };
function oberflaeche(r, x0, y0) {
  if (!r.stoffe) return hex(r.farben?.wand, r.farben?.boden); const z = (v) => Math.round(v * 100) / 100, W = r.stoffe.waende ?? {}, L = {}; r.p.forEach((_, i) => { const s = W[i]; if (s) L[s.code] = (L[s.code] ?? 0) + kante(r.p, i).l; }); const haupt = Object.entries(L).sort((a, b) => b[1] - a[1])[0]?.[0], hs = Object.values(W).find((s) => s.code === haupt);
  const t = stoff(r.farben?.wand, hs && { ...hs, farbe: r.farben?.wand ?? hs.farbe }) + "/" + stoff(r.farben?.boden, r.stoffe.boden && { ...r.stoffe.boden, farbe: r.farben?.boden ?? r.stoffe.boden.farbe }) + r.p.map((_, i) => { if (!W[i] || W[i].code === haupt) return ""; const e = kante(r.p, i); return `~${z(e.a[0] - x0)},${z(e.a[1] - y0)},${z(e.b[0] - x0)},${z(e.b[1] - y0)},${stoff(null, W[i])}`; }).join(""); return t === "/" ? [] : [t.replace(/\/$/, "")];
}
export function planAus(scan) {
  const R = entzerre(scan), hinweise = [], D = scan.aussen > 0 ? scan.aussen : .365;
  if (!R.length) return null;
  const klein = R.flatMap((r) => vereinfache(r, D, hinweise));
  const { p: kontur, teile } = umriss(R, D), innen = [], zwischen = [], deckt = new Map();
  for (const r of R) for (const t of r.offen ?? []) hinweise.push(`${r.name}: ${t}`);
  if (teile > 1) hinweise.push("Einige Räume hängen nicht zusammen. Fehlt ein Flur dazwischen?");
  const decke = (k, u, o) => (deckt.get(k) ?? deckt.set(k, []).get(k)).push([u, o]);
  R.forEach((r, ri) => r.p.forEach((_, i) => { const e = kante(r.p, i);
    R.forEach((t, ti) => { if (ti !== ri) t.p.forEach((_, j) => { const f = kante(t.p, j), ab = punkt(minus(f.a, e.a), e.n), [u, o] = spanne(e, f);
      if (punkt(e.n, f.n) > -.998 || ab < .03 || ab > .6 || o - u < .2) return;
      decke(ri + "/" + i, u, o); if (ti < ri) return;
      const q = (x) => [e.a[0] + e.r[0] * x + (e.n[0] * ab) / 2, e.a[1] + e.r[1] * x + (e.n[1] * ab) / 2]; innen.push([...q(u), ...q(o), ab]); const z = zwischen.find((x) => x.k === ri + "-" + ti); if (z) z.d = Math.min(z.d, ab); else zwischen.push({ k: ri + "-" + ti, von: r.name, bis: t.name, d: ab }); }); }); }));
  R.forEach((r, ri) => r.p.forEach((_, i) => { // Wandstücke ohne gescannten Nachbarraum und nicht an der Außenwand
    const e = kante(r.p, i); let frei = [[0, e.l]];
    for (const [u, o] of deckt.get(ri + "/" + i) ?? []) frei = frei.flatMap(([a, b]) => [[a, Math.min(b, u)], [Math.max(a, o), b]].filter(([x, y]) => y > x));
    kontur.forEach((_, j) => { const k = kante(kontur, j); if (punkt(k.n, e.n) < .998 || Math.abs(punkt(minus(k.a, e.a), e.n) - D) > .05) return; const [u, o] = spanne(e, k); frei = frei.flatMap(([a, b]) => [[a, Math.min(b, u)], [Math.max(a, o), b]].filter(([x, y]) => y > x)); });
    for (const [a, b] of frei) if (b - a > .45) { const q = (x) => [e.a[0] + e.r[0] * x + e.n[0] * .0575, e.a[1] + e.r[1] * x + e.n[1] * .0575]; innen.push([...q(a), ...q(b), .115]); hinweise.push(`Hinter einer Wand von ${r.name} ist nichts gescannt. Dort ist 11,5 cm angenommen.`); }
  }));
  for (let i = 0; i < innen.length; i++) for (let j = i + 1; j < innen.length; j++) { // Stücke derselben Wand verbinden
    const a = innen[i], b = innen[j], l = Math.hypot(a[2] - a[0], a[3] - a[1]), r = [(a[2] - a[0]) / l, (a[3] - a[1]) / l], t = [[b[0], b[1]], [b[2], b[3]]].map((q) => minus(q, a)), x = t.map((q) => punkt(q, r)), y = t.map((q) => Math.abs(kreuz(r, q)));
    const grob = Object.keys(scan.waende ?? {}).length ? 1 : 3.4; if (Math.max(...y) > .03 * Math.min(grob, 1.7) || Math.abs(a[4] - b[4]) > .02 * grob || Math.min(...x) > l + .45 || Math.max(...x) < -.45) continue;
    const u = Math.min(0, ...x), o = Math.max(l, ...x); innen[i] = [a[0] + r[0] * u, a[1] + r[1] * u, a[0] + r[0] * o, a[1] + r[1] * o, (a[4] + b[4]) / 2]; innen.splice(j, 1); i = -1; break;
  }
  innen.push(...klein);
  const x0 = Math.min(...kontur.map((q) => q[0])), y0 = Math.min(...kontur.map((q) => q[1])), z = (v) => Math.round(v * 1e3) / 1e3, tueren = [], fenster = [];
  for (const r of R) for (const o of r.oeff) {
    const e = kante(r.p, o.k), m = [e.a[0] + e.r[0] * o.mitte, e.a[1] + e.r[1] * o.mitte]; let id = null, t = 0;
    innen.forEach((w, i) => { const l = Math.hypot(w[2] - w[0], w[3] - w[1]), q = [(w[2] - w[0]) / l, (w[3] - w[1]) / l], v = minus(m, w), u = punkt(v, q); if (Math.abs(kreuz(q, e.r)) < .05 && Math.abs(kreuz(q, v)) < w[4] / 2 + .03 && u > 0 && u < l) { id = "i" + i; t = u; } });
    if (!id) kontur.forEach((_, i) => { const k = kante(kontur, i), u = punkt(minus(m, k.a), k.r); if (punkt(k.n, e.n) > .99 && Math.abs(punkt(minus(k.a, m), k.n) - D) < .06 && u > 0 && u < k.l) { id = "a" + i; t = u; } });
    if (!id) { hinweise.push(`${o.art === "tuer" ? "Eine Tür" : "Ein Fenster"} in ${r.name} passt zu keiner Wand.`); continue; }
    const L = o.art === "tuer" ? tueren : fenster;
    if (L.some((q) => q[0] === id && Math.abs(q[1] - t) < .5)) continue; // von beiden Seiten gescannt
    L.push(o.art === "tuer" ? [id, z(t), z(o.breite), "li", "", ...hex(o.farbe?.blatt ?? o.farbe?.rahmen, o.farbe?.rahmen)] : [id, z(t), z(o.breite), z(o.bruestung ?? .9), z(o.hoch ?? 1.26), ...hex(o.farbe?.rahmen)]);
  }
  const ohne = R.filter((r) => r.p.length === 4 ? !((r.mess[0] || r.mess[2]) && (r.mess[1] || r.mess[3])) : !Object.keys(r.mess).length).map((r) => r.name);
  const grob = ohne.filter((n) => !R.find((r) => r.name === n).lidar), fein = ohne.filter((n) => !grob.includes(n) && !Object.keys(R.find((r) => r.name === n).mess).length); if (grob.length) hinweise.push(`Ohne Kontrollmaß, einige Zentimeter ungenau: ${grob.join(", ")}.`); if (fein.length) hinweise.push(`Kein Kontrollmaß: ${fein.join(", ")}. Miss eine Wand nach, dann ist auch der Maßstab sicher.`);
  for (const r of R) if (r.lidar) { const w = r.art.map((a, i) => (a === "s" && r.p.length === r.art.length && laenge(r.p, i) > .5 ? i + 1 : 0)).filter(Boolean); if (w.length) hinweise.push(`${r.name}: Wand ${w.join(", ")} ${w.length > 1 ? "stehen" : "steht"} nicht rechtwinklig. So ist es gezeichnet.`); }
  const mitte = (p) => { let best = [p[0][0], p[0][1], -1]; const X = p.map((q) => q[0]), Y = p.map((q) => q[1]), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), d = Math.max(...Y); // Punkt mit größtem Wandabstand
    for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) { const q = [a + ((b - a) * i) / 20, c + ((d - c) * j) / 20]; let in_ = false, w = 1e9; p.forEach((_, k) => { const e = kante(p, k), v = minus(q, e.a), u = Math.min(Math.max(punkt(v, e.r), 0), e.l); w = Math.min(w, Math.hypot(v[0] - e.r[0] * u, v[1] - e.r[1] * u)); if (e.a[1] > q[1] !== e.b[1] > q[1] && q[0] < ((e.b[0] - e.a[0]) * (q[1] - e.a[1])) / (e.b[1] - e.a[1]) + e.a[0]) in_ = !in_; }); if (in_ && w > best[2] + 1e-6) best = [...q, w]; } return best; };
  const hoehen = R.map((r) => r.h), h = Math.max(...hoehen);
  if (h - Math.min(...hoehen) > .05) hinweise.push("Die Räume sind verschieden hoch. Gebaut wird mit der größten Höhe.");
  const netze = {}, moebel = R.flatMap((r, ri) => r.moebel.map((m, mi) => { const k = m.netz && (typeof m.netz === "string" ? m.netz : `${ri}-${mi}`); if (k) netze[k] = m.netz; return [m.art, z(m.x - x0), z(m.y - y0), m.b, m.t, m.w, ...(m.hm || k ? [m.hm ?? 0] : []), ...(k ? [k] : [])]; }));
  return { hinweise: [...new Set(hinweise)], raeume: R, zwischen, netze, plan: { ...(moebel.length && { moebel, moebelAus: scan.zeigen !== "moebel" }),
    titel: scan.titel || "Bestand", h: z(h), aussen: { p: kontur.map((q) => [z(q[0] - x0), z(q[1] - y0)]), d: D },
    innen: innen.map((w) => [z(w[0] - x0), z(w[1] - y0), z(w[2] - x0), z(w[3] - y0), z(w[4])]), tueren, fenster, raeume: R.map((r) => { const m = mitte(r.p); return [r.name, z(m[0] - x0), z(m[1] - y0), ...oberflaeche(r, x0, y0)]; }),
    tragend: [...kontur.map((_, i) => "a" + i), ...innen.flatMap((w, i) => (w[4] >= .17 ? ["i" + i] : []))] } };
}
