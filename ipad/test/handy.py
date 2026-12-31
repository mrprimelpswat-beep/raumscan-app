"""Direkte Verbindung zum Handy im eigenen WLAN.

Einmal koppeln per QR-Code, danach nimmt der PC Raumscans nur von diesem Handy an. Der Inhalt ist mit dem Schlüssel aus dem
QR-Code verschlüsselt (AES-GCM); ausgepackt wird er erst im Fenster der App. Dieser Teil kann nichts lesen, ändern oder steuern."""
import base64, hashlib, hmac, json, os, re, secrets, socket, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import windows as win

SEITE = "https://mrprimelpswat-beep.github.io"
PORT = int(os.environ.get("REVIT_APP_HANDYPORT", "47824"))
HERKUNFT = {SEITE, os.environ.get("REVIT_APP_HERKUNFT", SEITE)}
GROESSTE = 160_000_000
LIVE = 400_000
ID = re.compile(r"[\w-]{8,40}")


class Handy:
    def __init__(self, daten, melde, melde_live=lambda: None):
        self.datei, self.eingang, self.melde = daten / "handy.json", daten / "eingang", melde
        self.antworten, self.angenommen, self.server, self.platz, self.gesehen = {}, [], None, threading.Semaphore(2), 0
        self.live, self.lage, self.lage_seit, self.melde_live = None, b"", 0, melde_live  # letzte Meldung vom iPad, letzte Lage vom Fenster; beides bleibt verschlüsselt
        self.schluessel = json.loads(self.datei.read_text("utf-8"))["k"] if self.datei.exists() else None

    def starten(self):
        if self.schluessel and not self.server:
            self.server = ThreadingHTTPServer(("0.0.0.0", PORT), type("HandyAnfrage", (Anfrage,), {"handy": self}))
            self.server.daemon_threads = True
            threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def stoppen(self):
        if self.server:
            self.server.shutdown()
            self.server.server_close()
            self.server = None

    def koppeln(self):
        """Schlüssel anlegen, Firewall für genau diesen Port im eigenen Netz öffnen, Adresse für den QR-Code liefern."""
        frei = win.firewall(PORT)
        if not self.schluessel:
            self.schluessel = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode().rstrip("=")
            self.datei.write_text(json.dumps({"k": self.schluessel}), "utf-8")
        self.starten()
        return {"adresse": f"{SEITE}/raumscan-app/#pc={','.join(adressen())}~{PORT}~{self.schluessel}", "frei": frei}

    def trennen(self):
        self.stoppen()
        self.schluessel, self.live, self.lage = None, None, b""
        self.datei.unlink(missing_ok=True)

    def echt(self, zeichen, *teile):
        k = base64.urlsafe_b64decode(self.schluessel + "=")
        soll = hmac.new(hmac.new(k, b"mac", hashlib.sha256).digest(), "\n".join(teile).encode(), hashlib.sha256).hexdigest()
        return hmac.compare_digest(soll, zeichen)

    def wartend(self):
        return [f.stem for f in sorted(self.eingang.glob("*.bin"), key=lambda f: f.stat().st_mtime)] if self.eingang.is_dir() else []

    def hole(self, kennung):
        return (self.eingang / f"{kennung}.bin").read_bytes() if ID.fullmatch(kennung) else b""

    def erledigt(self, kennung):
        if ID.fullmatch(kennung):
            (self.eingang / f"{kennung}.bin").unlink(missing_ok=True)

    def antworte(self, kennung, inhalt):
        """Verschlüsselte Rückmeldung fürs Handy. Nur die letzten fünf bleiben."""
        self.antworten[kennung] = inhalt
        for alt in list(self.antworten)[:-5]:
            del self.antworten[alt]


def adressen():
    """Eigene Adressen im Heimnetz, die benutzte zuerst, dazu der Rechnername, falls sich die Nummer ändert."""
    a = []
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:  # schickt nichts, fragt nur nach dem Weg
            s.connect(("192.0.2.1", 9))
            a.append(s.getsockname()[0])
    except OSError:
        pass
    try:
        a += socket.gethostbyname_ex(socket.gethostname())[2]
    except OSError:
        pass
    a = [x for x in dict.fromkeys(a) if re.match(r"10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.", x) or x == os.environ.get("REVIT_APP_HANDYIP")]
    return a[:3] + ([socket.gethostname() + ".local"] if re.fullmatch(r"[A-Za-z0-9-]{1,30}", socket.gethostname()) else [])


class Anfrage(BaseHTTPRequestHandler):
    handy, protocol_version, timeout = None, "HTTP/1.1", 60

    def log_message(self, *a):
        pass

    def antwort(self, code, inhalt=b""):
        self.send_response(code)
        if self.headers.get("Origin") in HERKUNFT:
            self.send_header("Access-Control-Allow-Origin", self.headers["Origin"])
            self.send_header("Access-Control-Allow-Methods", "GET, POST")
        self.send_header("Connection", "close")
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(inhalt)))
        self.end_headers()
        self.wfile.write(inhalt)

    def do_OPTIONS(self):
        self.antwort(204)

    def pruefe(self, art, laenge=0):
        """Ohne gültiges Zeichen wird nichts gelesen. Das Zeichen gilt nur für diese Kennung und Länge."""
        q = {k: v[0] for k, v in parse_qs(urlparse(self.path).query).items()}
        ok = bool(self.handy.schluessel) and bool(ID.fullmatch(q.get("id", ""))) and self.handy.echt(q.get("z", ""), art, q["id"], str(laenge))
        if ok:
            self.handy.gesehen = time.time()
        return q["id"] if ok else None

    def do_GET(self):
        weg = urlparse(self.path).path
        if weg not in ("/da", "/stand"):
            return self.antwort(404)
        kennung = self.pruefe(weg[1:])
        if not kennung:
            return self.antwort(403)
        if weg == "/da":
            return self.antwort(200, b"da")
        if kennung in self.handy.antworten:
            return self.antwort(200, self.handy.antworten[kennung])
        self.antwort(202 if kennung in self.handy.wartend() or kennung in self.handy.angenommen else 404)

    def austausch(self, laenge):
        """Laufende Verbindung: Das iPad meldet, was es tut, und bekommt die Lage am PC zurück."""
        kennung = self.pruefe("live", laenge)
        inhalt = self.rfile.read(laenge) if kennung else b""
        if len(inhalt) != laenge:
            self.close_connection = True
            return self.antwort(403)
        self.handy.live = (kennung, inhalt)
        self.antwort(200, self.handy.lage if time.time() - self.handy.lage_seit < 20 else b"")
        self.handy.melde_live()

    def do_POST(self):
        try:
            laenge = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            laenge = 0
        if urlparse(self.path).path == "/live" and 28 < laenge <= LIVE:
            return self.austausch(laenge)
        kennung = self.pruefe("scan", laenge) if urlparse(self.path).path == "/scan" and 28 < laenge <= GROESSTE else None
        if not kennung:
            self.close_connection = True
            return self.antwort(403)
        with self.handy.platz:
            inhalt = self.rfile.read(laenge)
        if len(inhalt) != laenge:
            self.close_connection = True
            return
        neu = kennung not in self.handy.angenommen
        if neu:  # derselbe Scan zweimal geschickt zählt nur einmal
            self.handy.eingang.mkdir(exist_ok=True)
            teil = self.handy.eingang / f"{kennung}.teil"
            teil.write_bytes(inhalt)
            teil.replace(self.handy.eingang / f"{kennung}.bin")
            self.handy.angenommen.append(kennung)
            del self.handy.angenommen[:-50]
        self.antwort(200, b"da")
        if neu:
            self.handy.melde(kennung)
