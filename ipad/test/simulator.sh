#!/bin/bash
# Startet die App auf dem ältesten und dem neuesten verfügbaren iPad-Simulator und macht Bilder.
A=$(find /tmp/s/Build/Products -name "*.app" | head -1); mkdir -p /tmp/bilder
G=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
L=[(tuple(int(z) for z in r.split("iOS-")[1].split("-")),d["udid"]) for r,D in json.load(sys.stdin)["devices"].items() if "iOS-" in r for d in D if "iPad Pro 11" in d["name"]]
L.sort(); print("\n".join(".".join(map(str,v))+" "+u for v,u in dict([L[0],L[-1]]).items()))')
echo "$G"
fertig() { for _ in $(seq 24); do xcrun simctl io $1 screenshot $2 > /dev/null 2>&1; [ $(stat -f %z $2) -gt 120000 ] && return; sleep 5; done; } # ein leerer Startbildschirm ist als PNG winzig
eine() {
  xcrun simctl boot $2; xcrun simctl bootstatus $2 > /dev/null; xcrun simctl install $2 "$A"; xcrun simctl launch $2 de.raumscan.ipad; sleep 12
  fertig $2 /tmp/bilder/hell-$1.png; xcrun simctl ui $2 appearance dark; sleep 4; xcrun simctl io $2 screenshot /tmp/bilder/dunkel-$1.png
  xcrun simctl terminate $2 de.raumscan.ipad; xcrun simctl launch $2 de.raumscan.ipad -beispiel; sleep 15; fertig $2 /tmp/bilder/beispiel-$1.png # Netz schreiben und lesen, 3D-Ansicht
  xcrun simctl spawn $2 launchctl list | grep -q de.raumscan.ipad && echo "LAEUFT auf $1" || { echo "LAEUFT NICHT auf $1"; touch /tmp/kaputt; }
}
while read -r v u; do eine $v $u < /dev/null; xcrun simctl shutdown $u; done <<< "$G"; sleep 4 # nacheinander: zwei zugleich überlasten den Cloud-Rechner
for f in ~/Library/Logs/DiagnosticReports/Raumscanner*.ips; do test -f "$f" && python3 -c '
import json,sys
j=json.loads(open(sys.argv[1]).read().split("\n",1)[1]);print("ABSTURZ",j.get("exception"),j.get("termination"),j.get("asi"));b=j["usedImages"]
for t in j["threads"]:
    if t.get("triggered"):
        for f in t["frames"][:22]: print("  ABSTURZ",b[f["imageIndex"]].get("name"),f.get("symbol"),f.get("sourceFile"),f.get("sourceLine"))' "$f"; done
test ! -e /tmp/kaputt
