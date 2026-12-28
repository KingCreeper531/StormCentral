"""Asks IEM for the four months, one question at a time: `get.py <folder>`. Every answer is kept."""
import json, os, sys, time, urllib.request as U
out = sys.argv[1]; P = json.load(open("../snow/places.json")); ids = sorted({x for p in P for x in [p["place"][0], *(n[0] for n in p["near"])]})
for m in (4, 7, 10):
    for k in range(0, len(ids), 110):
        f = f"{out}/m-2024-{m:02}-{k // 110}.csv"
        if os.path.exists(f): continue
        s = "".join(f"&station={x[1:]}" for x in ids[k:k + 110])
        url = f"https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?data=metar&year1=2024&month1={m}&day1=1&year2=2024&month2={m + 1}&day2=1&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&report_type=3&report_type=4{s}"
        for wait in (400, 600, 900):
            try:
                b = U.urlopen(U.Request(url, headers={"User-Agent": "weather-page-test"}), timeout=300).read(); assert b.count(b"\n") > 1000
                open(f, "wb").write(b); print(f, len(b), flush=True); break
            except Exception as e: print(repr(e)[:90], flush=True); time.sleep(wait)
        time.sleep(90)
print("DONE")
