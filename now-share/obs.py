"""The airports' reports, one month a file, one request at a time (Iowa State). In the data folder: obs.py"""
import json, os, time, urllib.parse as Q, urllib.request as U
P = json.load(open(os.path.dirname(os.path.abspath(__file__)) + "/places.json")); os.makedirs("obs", exist_ok=True)
M = [(2025, 12)] + [(2026, m) for m in range(1, 13)]
for a, b in zip(M, M[1:] + [(2027, 1)]):
    fn = f"obs/m-{a[0]}-{a[1]:02}.csv"
    if os.path.exists(fn): continue
    u = "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?" + Q.urlencode([("station", p["id"][1:]) for p in P] + [("data", "metar"), ("year1", a[0]), ("month1", a[1]), ("day1", 1), ("year2", b[0]), ("month2", b[1]), ("day2", 1), ("tz", "Etc/UTC"), ("format", "onlycomma"), ("latlon", "no"), ("missing", "empty"), ("trace", "T"), ("direct", "no"), ("report_type", "3"), ("report_type", "4")])
    for wait in (90, 300, 900, 0):
        try:
            t = U.urlopen(U.Request(u, headers={"User-Agent": "weather-page-test"}), timeout=240).read(); assert t.startswith(b"station,valid,metar")
            open(fn, "wb").write(t); print(fn, t.count(b"\n"), flush=True); break
        except Exception as e:
            print(repr(e)[:90], flush=True); time.sleep(wait)
    time.sleep(60)
print("DONE", flush=True)
