// Fotos aus dem Kamerabild der AR-Sitzung und ihr Speicher auf dem Handy (IndexedDB, weil localStorage zu klein ist).
let db; const auf = () => (db ??= new Promise((ja, nein) => { const r = indexedDB.open("raumscan", 1); r.onupgradeneeded = () => r.result.createObjectStore("fotos"); r.onsuccess = () => ja(r.result); r.onerror = () => nein(r.error); }));
const tun = async (art, f) => { const s = (await auf()).transaction("fotos", art).objectStore("fotos"), r = f(s); return new Promise((ja, nein) => { r.onsuccess = () => ja(r.result); r.onerror = () => nein(r.error); }); };
export const legeFoto = (id, bild) => tun("readwrite", (s) => s.put(bild, id)), holeFoto = (id) => tun("readonly", (s) => s.get(id)), loescheFoto = (id) => tun("readwrite", (s) => s.delete(id)), leereFotos = () => tun("readwrite", (s) => s.clear());

/** Gibt eine Funktion zurück, die das aktuelle Kamerabild als JPEG liefert, oder null, wenn der Browser das nicht kann. */
export function knipser(sitzung, gl) {
  let bindung; try { bindung = new XRWebGLBinding(sitzung, gl); if (!bindung.getCameraImage) return null; } catch { return null; }
  const bau = (art, t) => { const s = gl.createShader(art); gl.shaderSource(s, t); gl.compileShader(s); return s; }, p = gl.createProgram();
  gl.attachShader(p, bau(gl.VERTEX_SHADER, "attribute vec2 a;varying vec2 u;void main(){u=a*.5+.5;gl_Position=vec4(a,0.,1.);}")); gl.attachShader(p, bau(gl.FRAGMENT_SHADER, "precision mediump float;varying vec2 u;uniform sampler2D t;void main(){gl_FragColor=vec4(texture2D(t,u).rgb,1.);}")); gl.linkProgram(p);
  const ecken = gl.createBuffer(), ziel = gl.createTexture(), rahmen = gl.createFramebuffer(), c = document.createElement("canvas"), g = c.getContext("2d"); let W = 0, H = 0;
  gl.bindBuffer(gl.ARRAY_BUFFER, ecken); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  return (kamera) => {
    const f = Math.min(1, 1100 / Math.max(kamera.width, kamera.height)), w = Math.round(kamera.width * f), h = Math.round(kamera.height * f), bild = bindung.getCameraImage(kamera); if (!bild || !w) return null;
    if (w !== W || h !== H) { W = c.width = w; H = c.height = h; gl.bindTexture(gl.TEXTURE_2D, ziel); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.bindFramebuffer(gl.FRAMEBUFFER, rahmen); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ziel, 0); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, rahmen); gl.viewport(0, 0, w, h); gl.useProgram(p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bild); gl.uniform1i(gl.getUniformLocation(p, "t"), 0);
    const a = gl.getAttribLocation(p, "a"); gl.bindBuffer(gl.ARRAY_BUFFER, ecken); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const roh = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, roh); gl.bindTexture(gl.TEXTURE_2D, null);
    const d = g.createImageData(w, h); for (let y = 0; y < h; y++) d.data.set(roh.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); // WebGL zählt die Zeilen von unten
    g.putImageData(d, 0, 0); return c.toDataURL("image/jpeg", .72);
  };
}
