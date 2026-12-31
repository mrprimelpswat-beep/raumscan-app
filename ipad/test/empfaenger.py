# Echter Empfänger (handy.py), packt die Sendung aus und antwortet wie das App-Fenster
import gzip, hashlib, hmac, json, os, pathlib, sys, time, types
sys.modules["windows"] = types.SimpleNamespace(firewall=lambda p: True); import handy
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
d = pathlib.Path("daten"); d.mkdir(exist_ok=True); key = sys.argv[1]; (d / "handy.json").write_text(json.dumps({"k": key}))
import base64; k = hmac.new(base64.urlsafe_b64decode(key + "="), b"enc", hashlib.sha256).digest()
def da(i):
    b = h.hole(i); t = json.loads(gzip.decompress(AESGCM(k).decrypt(b[:12], b[12:], i.encode()))); print("EMPFANGEN", t["name"], t["text"], (t["b"] or "")[:30], t["c"], flush=True); iv = os.urandom(12); h.antworte(i, iv + AESGCM(k).encrypt(iv, gzip.compress('{"plan":"zurück"}'.encode()), i.encode()))
def live():
    i, b = h.live; t = json.loads(gzip.decompress(AESGCM(k).decrypt(b[:12], b[12:], i.encode()))); n = os.urandom(12).hex(); iv = os.urandom(12)
    h.lage, h.lage_seit = n.encode() + iv + AESGCM(k).encrypt(iv, gzip.compress(json.dumps({"projekt": "Prüfhaus", "echo": t["scan"]}, ensure_ascii=False).encode()), n.encode()), time.time()
h = handy.Handy(d, da, live); h.starten(); time.sleep(90)
