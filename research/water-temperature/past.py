# Water temperature at noon or so on the 15th of each month of 2026 (gauge reports, Iowa Environmental Mesonet), and the airports' daily temperatures.
import csv, io, json, math, os, time, urllib.request, urllib.parse
J = json.load(open("pick.json")); ask = J["ask"]; U = "https://mesonet.agron.iastate.edu/"
def get(p, q):
    for k in range(3):
        try: return urllib.request.urlopen(U + p + "?" + urllib.parse.urlencode(q, safe=",:"), timeout=100).read().decode("utf-8", "replace")
        except Exception as e: print(p, e); time.sleep(5)
W = {}
for m in range(1, 13):
    day = f"2026-{m:02d}-15"; W[day] = {}
    for i in range(0, len(ask), 160):
        t = get("cgi-bin/request/hads.py", {"stations": ",".join(ask[i:i + 160]), "sts": day + "T18:00Z", "ets": day + "T20:01Z", "what": "txt", "delim": "comma"})
        for r in csv.DictReader(io.StringIO(t or "")):
            v = [float(x) for k, x in r.items() if k and k.startswith("TWI") and x not in ("", None)]
            if v and 28 <= v[0] <= 100: W[day].setdefault(r["station"], []).append((v[0] - 32) / 1.8)
        time.sleep(.5)
    W[day] = {k: sorted(v)[len(v) // 2] for k, v in W[day].items()}; print(day, len(W[day]), flush=True)
json.dump(W, open("water.json", "w"))
