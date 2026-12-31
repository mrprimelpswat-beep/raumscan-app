// Direkt an den eigenen PC: im WLAN, verschlüsselt mit dem Schlüssel aus dem QR-Code. Ist der PC aus, wartet der Scan hier und geht später hinaus.
import { legePost, holePost, loeschePost, postIds } from "./fotos.js";
const PC = "raumscan-pc", EIGEN = /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))(\.\d{1,3}){2,3}$|^[\w-]{1,30}\.local$/i, te = new TextEncoder();
const lies = () => { try { return JSON.parse(localStorage[PC]); } catch { return null; } };
export const gekoppelt = () => !!lies(), koppeln = (pc) => { localStorage[PC] = JSON.stringify(pc); }, trennen = () => { delete localStorage[PC]; postIds().then((L) => L.forEach(loeschePost)).catch(() => {}); };
/** Liest den QR-Code aus der Adresse und nimmt ihn dort sofort weg. Nur Adressen aus dem Heimnetz zählen. */
export function einladung() {
  const m = location.hash.match(/^#pc=([^~]+)~(\d{2,5})~([\w-]{43})$/); if (!m) return null; history.replaceState(null, "", location.pathname);
  const wo = m[1].split(",").filter((a) => EIGEN.test(a)); return wo.length ? { wo, port: +m[2], k: m[3] } : null;
}
const roh = (k) => Uint8Array.from(atob(k.replace(/-/g, "+").replace(/_/g, "/") + "="), (c) => c.charCodeAt(0)), hmac = async (k, t) => new Uint8Array(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", k, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), te.encode(t)));
const zeichen = async (pc, ...teile) => [...(await hmac(await hmac(roh(pc.k), "mac"), teile.join("\n")))].map((b) => b.toString(16).padStart(2, "0")).join(""), geheim = async (pc) => crypto.subtle.importKey("raw", await hmac(roh(pc.k), "enc"), "AES-GCM", false, ["encrypt", "decrypt"]);
const kennung = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("");
export async function verpacke(pc, id, daten) { const iv = crypto.getRandomValues(new Uint8Array(12)), klein = await new Response(new Blob([JSON.stringify(daten)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer(); return new Blob([iv, await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: te.encode(id) }, await geheim(pc), klein)]); }
export async function oeffne(pc, id, puffer) { const b = new Uint8Array(puffer), klar = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12), additionalData: te.encode(id) }, await geheim(pc), b.slice(12)); return new Response(new Blob([klar]).stream().pipeThrough(new DecompressionStream("gzip"))).json(); }

const ruf = async (pc, wo, art, id, zeit, body) => { const z = await zeichen(pc, art, id, String(body?.size ?? 0)); return fetch(`http://${wo}:${pc.port}/${art}?id=${id}&z=${z}`, { ...(body && { method: "POST", body }), targetAddressSpace: "local", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(zeit) }); };
const darf = async () => { try { return (await navigator.permissions.query({ name: "local-network" })).state; } catch { return "?"; } };
/** Sucht den PC unter allen bekannten Adressen zugleich. Fragt Chrome gerade nach der Erlaubnis, warten wir länger. */
export async function finde(pc = lies()) {
  const erlaubt = await darf(), sperre = "Chrome darf nicht ins Heimnetz. Tippe links neben der Adresse auf das Symbol, dann „Berechtigungen“, und erlaube „Geräte im lokalen Netzwerk“."; if (erlaubt === "denied") throw new Error(sperre); let falsch = false;
  try { return await Promise.any(pc.wo.map(async (wo) => { const a = await ruf(pc, wo, "da", kennung(), erlaubt === "granted" ? 6000 : 60000); if (a.status === 403) falsch = true; if (!a.ok || (await a.text()) !== "da") throw new Error(); return wo; })); }
  catch { if ((await darf()) === "denied") throw new Error(sperre); throw new Error(falsch ? "Der PC kennt dieses Handy nicht mehr. Klick dort auf „Handy verbinden“ und scanne den neuen Code." : "Der PC antwortet nicht. Ist er an, der Revit-Assistent offen und das Handy im selben WLAN?"); }
}

let sag = () => {}, laeuft = false; const offen = new Map(); // offen: angekommene Scans, deren Auswertung noch aussteht
const gross = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1).replace(".", ",")} MB` : `${Math.ceil(n / 1000)} KB`);
export async function verschicke(daten) { const id = kennung(); await legePost(id, await verpacke(lies(), id, daten)); await leeren(); }
/** Schickt alles Wartende und fragt nach Ergebnissen. Läuft beim Öffnen der Seite und solange etwas offen ist. */
async function leeren() {
  const pc = lies(); if (!pc || laeuft) return; laeuft = true;
  try {
    const ids = await postIds(); if (!ids.length && !offen.size) return; let wo; if (ids.length) sag("Suche den PC …"); try { wo = await finde(pc); } catch (e) { if (ids.length) sag(`${e.message} Der Scan wartet hier und geht von selbst hinaus, sobald der PC antwortet und diese Seite offen ist.`); return; }
    for (const id of ids) { const p = await holePost(id); if (!p) continue; sag(`${gross(p.size)} werden übertragen …`); let a; try { a = await ruf(pc, wo, "scan", id, 300000, p); } catch {} if (!a?.ok) return sag("Die Übertragung ist abgebrochen. Ich versuche es gleich noch einmal."); await loeschePost(id); offen.set(id, Date.now()); sag("Am PC angekommen. Dort werden gerade die Fotos ausgewertet, das dauert ein paar Minuten."); }
    for (const [id, seit] of offen) { const a = await ruf(pc, wo, "stand", id, 8000).catch(() => null); if (a?.status === 200) { offen.delete(id); try { const e = await oeffne(pc, id, await a.arrayBuffer()); sag(e.fehler ? "Der PC konnte den Scan nicht öffnen." : e.abgelegt ? "Am PC gespeichert. Dort ist noch etwas anderes offen, der Scan liegt auf der Startseite bereit." : "Fertig. Der Plan ist am PC geöffnet.", e.abgelegt ? null : e); } catch {} } else if (a?.status === 404 || Date.now() - seit > 1200000) offen.delete(id); }
  } finally { laeuft = false; }
}
export function postweg(f) { sag = f; const los = () => { if (!document.hidden) leeren().catch(() => {}); }; setInterval(los, 5000); addEventListener("online", los); document.addEventListener("visibilitychange", los); los(); }
