"""Asks IEM, one question at a time, and keeps every answer: `get.py <folder>`."""
import json, os, sys, time, urllib.request as U
out = sys.argv[1]; P = json.load(open("places.json")); os.makedirs(out, exist_ok=True)
def get(url, name, least):
    f = f"{out}/{name}"
    if os.path.exists(f): return
    for wait in (300, 600, 900):
        try:
            b = U.urlopen(U.Request(url, headers={"User-Agent": "weather-page-test"}), timeout=300).read()
            assert b.count(b"\n") > least, b[:100]
            open(f, "wb").write(b); print(name, len(b), flush=True); break
        except Exception as e: print(name, repr(e)[:90], flush=True); time.sleep(wait)
    time.sleep(20)
base = "https://mesonet.agron.iastate.edu/cgi-bin/request/"
ids = sorted({x for p in P for x in [p["place"][0], *(n[0] for n in p["near"])]})
for y in (2023, 2024):
    for m in (11, 12, 1, 2, 3):
        yy = y + (m < 11); nx = (yy + (m == 12), m % 12 + 1)
        for k in range(0, len(ids), 110):
            s = "".join(f"&station={x[1:]}" for x in ids[k:k + 110])
            get(f"{base}asos.py?data=metar&year1={yy}&month1={m}&day1=1&year2={nx[0]}&month2={nx[1]}&day2=1&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&report_type=3&report_type=4{s}", f"m-{yy}-{m:02}-{k // 110}.csv", 1000)
for p in P:
    for y in (2023, 2024):
        x = p["place"][0]
        get(f"{base}mos.py?station={x}&model=NBS&sts={y}-10-31T00:00Z&ets={y + 1}-04-01T00:00Z&format=csv", f"nbs-{x}-{y}.csv", 100)
print("DONE")
