"""
Tornado warnings of the open days only, asked for in short pieces, so that none of a closed day is ever fetched.

  python warn.py <work> <days.txt>       → <work>/warn/*.zip, as prepare.warnings reads them; one request in 2 seconds
"""
import datetime as dt
import os
import sys
import time

import requests

URL = "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py"

def ask(a, b):
    return requests.get(URL, params=dict(accept="shapefile", sts=f"{a}T11:00Z", ets=f"{b + dt.timedelta(1)}T13:00Z", limitps="yes", phenomena="TO", significance="W", limit1="yes"), timeout=120)


if __name__ == "__main__":
    work, listed = sys.argv[1:]
    os.makedirs(f"{work}/warn", exist_ok=True)
    days, runs = sorted(dt.date.fromisoformat(d) for d in open(listed).read().split()), []
    for d in days:
        if runs and (d - runs[-1][1]).days == 1:
            runs[-1][1] = d
        else:
            runs.append([d, d])
    for a, b in runs:
        f = f"{work}/warn/{a}-{b}.zip"
        if os.path.exists(f):
            continue
        for k in range(5):
            try:
                r = ask(a, b)
                break
            except requests.ConnectionError:
                time.sleep(10 * (k + 1))
        else:
            raise SystemExit(f"{a}: no connection")
        if r.status_code == 200 and r.content[:2] == b"PK":
            open(f, "wb").write(r.content)
        elif b"no results" not in r.content.lower() and b"no data" not in r.content.lower():
            print(a, b, r.status_code, r.content[:80])
        time.sleep(2)
    print(len(runs), "pieces,", len(os.listdir(f"{work}/warn")), "with warnings")
