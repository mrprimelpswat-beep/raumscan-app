// Fotos aus dem Kamerabild der AR-Sitzung und ihr Speicher auf dem Handy (IndexedDB, weil localStorage zu klein ist).
let db; const auf = () => (db ??= new Promise((ja, nein) => { const r = indexedDB.open("raumscan", 2); r.onupgradeneeded = () => { for (const n of ["fotos", "post"]) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); }; r.onsuccess = () => ja(r.result); r.onerror = () => nein(r.error); }));
const tun = async (lager, art, f) => { const s = (await auf()).transaction(lager, art).objectStore(lager), r = f(s); return new Promise((ja, nein) => { r.onsuccess = () => ja(r.result); r.onerror = () => nein(r.error); }); };
export const legeFoto = (id, bild) => tun("fotos", "readwrite", (s) => s.put(bild, id)), holeFoto = (id) => tun("fotos", "readonly", (s) => s.get(id)), loescheFoto = (id) => tun("fotos", "readwrite", (s) => s.delete(id)), leereFotos = () => tun("fotos", "readwrite", (s) => s.clear());
// Postausgang: fertig verschlüsselte Scans, die noch zum PC müssen
export const legePost = (id, paket) => tun("post", "readwrite", (s) => s.put(paket, id)), holePost = (id) => tun("post", "readonly", (s) => s.get(id)), loeschePost = (id) => tun("post", "readwrite", (s) => s.delete(id)), postIds = () => tun("post", "readonly", (s) => s.getAllKeys());

const KANTE = 1920, PROBE = 256; // längste Seite der Fotos; die Schärfe misst ein Ausschnitt aus der Bildmitte in Originalgröße
/** Gibt zwei Funktionen zurück oder null, wenn der Browser das nicht kann: schaerfe(kamera) liefert schnell eine Zahl, bild(kamera) das JPEG. */
export function knipser(sitzung, gl) {
  let bindung; try { bindung = new XRWebGLBinding(sitzung, gl); if (!bindung.getCameraImage) return null; } catch { return null; }
  const bau = (art, t) => { const s = gl.createShader(art); gl.shaderSource(s, t); gl.compileShader(s); return s; }, p = gl.createProgram();
  gl.attachShader(p, bau(gl.VERTEX_SHADER, "attribute vec2 a;varying vec2 u;uniform vec2 f;void main(){u=vec2(.5,.5)+a*f*vec2(.5,-.5);gl_Position=vec4(a,0.,1.);}")); // gespiegelt: WebGL zählt die Zeilen von unten
  gl.attachShader(p, bau(gl.FRAGMENT_SHADER, "precision mediump float;varying vec2 u;uniform sampler2D t;void main(){gl_FragColor=vec4(texture2D(t,u).rgb,1.);}")); gl.linkProgram(p);
  const ecken = gl.createBuffer(), ziele = {}, c = document.createElement("canvas"), g = c.getContext("2d");
  gl.bindBuffer(gl.ARRAY_BUFFER, ecken); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const lies = (kamera, name, w, h, fx, fy) => {
    const bild = bindung.getCameraImage(kamera); if (!bild || !w) return null; const z = (ziele[name] ??= { tex: gl.createTexture(), rahmen: gl.createFramebuffer(), w: 0, h: 0 });
    gl.activeTexture(gl.TEXTURE0); gl.bindFramebuffer(gl.FRAMEBUFFER, z.rahmen);
    if (z.w !== w || z.h !== h) { z.w = w; z.h = h; z.roh = new Uint8ClampedArray(w * h * 4); gl.bindTexture(gl.TEXTURE_2D, z.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, z.tex, 0); }
    gl.viewport(0, 0, w, h); gl.useProgram(p); gl.bindTexture(gl.TEXTURE_2D, bild); gl.uniform1i(gl.getUniformLocation(p, "t"), 0); gl.uniform2f(gl.getUniformLocation(p, "f"), fx, fy);
    const a = gl.getAttribLocation(p, "a"); gl.bindBuffer(gl.ARRAY_BUFFER, ecken); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(z.roh.buffer)); gl.bindTexture(gl.TEXTURE_2D, null); return z.roh;
  };
  return {
    schaerfe(k) { // mittlerer Helligkeitssprung zwischen Nachbarpunkten, unscharfe Bilder haben kleine Sprünge
      const w = Math.min(PROBE, k.width), h = Math.min(PROBE * 2, k.height), d = lies(k, "probe", w, h, w / k.width, h / k.height); if (!d) return 0; let s = 0;
      for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) { const i = (y * w + x) * 4 + 1, v = 4 * d[i] - d[i - 4] - d[i + 4] - d[i - w * 4] - d[i + w * 4]; s += v * v; } return Math.sqrt(s / (w * h));
    },
    bild(k) {
      const f = Math.min(1, KANTE / Math.max(k.width, k.height)), w = Math.round(k.width * f), h = Math.round(k.height * f), d = lies(k, "voll", w, h, 1, 1); if (!d) return null;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } g.putImageData(new ImageData(d, w, h), 0, 0);
      return new Promise((ja, nein) => c.toBlob((b) => { if (!b) return nein(new Error("kein Bild")); const l = new FileReader(); l.onload = () => ja(l.result); l.onerror = () => nein(l.error); l.readAsDataURL(b); }, "image/jpeg", .85));
    },
  };
}
