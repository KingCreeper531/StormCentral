"""Reports of the places and their airports, November and December 2026 (Iowa State, one request a month). In the data folder: obs.py"""
import json, os, time, urllib.parse as Q, urllib.request as U
P = json.load(open("places.json")); A = sorted({x[1:] for p in P for x in [p["id"], *(a["icao"] for a in p["near"])]})
os.makedirs("obs", exist_ok=True)
for a, b in (((2026, 11), (2026, 12)), ((2026, 12), (2027, 1))):
    fn = f"obs/m-{a[0]}-{a[1]:02}.csv"
    if os.path.exists(fn): continue
    u = "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?" + Q.urlencode([("station", s) for s in A] + [("data", "metar"), ("year1", a[0]), ("month1", a[1]), ("day1", 1), ("year2", b[0]), ("month2", b[1]), ("day2", 1), ("tz", "Etc/UTC"), ("format", "onlycomma"), ("latlon", "no"), ("missing", "empty"), ("trace", "T"), ("direct", "no"), ("report_type", "3"), ("report_type", "4")])
    for wait in (90, 300, 900, 0):
        try:
            t = U.urlopen(U.Request(u, headers={"User-Agent": "weather-page-test"}), timeout=240).read(); assert t.startswith(b"station,valid,metar")
            open(fn, "wb").write(t); print(fn, t.count(b"\n"), flush=True); break
        except Exception as e:
            print(repr(e)[:90], flush=True); time.sleep(wait)
    time.sleep(60)
print("DONE", flush=True)
