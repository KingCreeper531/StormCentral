"""The radars' storm lists of the 50 minutes before each moment, one small request each, with a pause: get_lists.py <folder>"""
import datetime as dt
import json
import os
import sys
import time

import requests

URL = "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/nexrad_storm_attrs.py?sts={a}&ets={b}&radar=ALL&fmt=csv"
w = sys.argv[1]
os.makedirs(f"{w}/lists", exist_ok=True)
stamp = lambda t: dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
for m in json.load(open(f"{w}/drawn.json"))["moments"]:
    o = f"{w}/lists/{m['day']}.csv"
    if os.path.exists(o):
        continue
    for k in range(6):
        try:
            r = requests.get(URL.format(a=stamp(m["t"] - 3000), b=stamp(m["t"])), timeout=120)
            if r.status_code == 200 and r.text.startswith("VALID"):
                open(o, "w").write(r.text)
                break
        except requests.RequestException:
            pass
        time.sleep(20 * (k + 1))
    else:
        raise SystemExit(f"no list for {m['day']}")
    time.sleep(1.5)
print("done")
