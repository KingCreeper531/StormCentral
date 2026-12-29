"""One question a day to Iowa State's archive, with a pause; `python metar.py open|closed`."""
import json, os, sys, time, datetime as D, urllib.request as U
S = json.load(open("sites.json")); ids = ",".join(s[0] for s in S)
for o in json.load(open("days.json")):
    f = f"m/{o['day']}.csv"
    if o["closed"] != (sys.argv[1] == "closed") or os.path.exists(f): continue
    d = D.date.fromisoformat(o["day"]); a, b = d - D.timedelta(days=1), d + D.timedelta(days=1)
    u = f"https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station={ids}&data=metar&sts={a}T22:00Z&ets={b}T01:30Z&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&trace=empty&report_type=3&report_type=4"
    for i in range(5):
        try:
            x = U.urlopen(U.Request(u, headers={"User-Agent": "weather-page-test"}), timeout=300).read(); assert x.count(b"\n") > 5000, x[:100]
            open(f, "wb").write(x); print(o["day"], len(x), flush=True); break
        except Exception as e: print(o["day"], repr(e)[:120], flush=True); time.sleep(600)
    time.sleep(130)
print("DONE")
