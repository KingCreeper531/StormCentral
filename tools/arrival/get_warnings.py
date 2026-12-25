"""The storm warnings in effect at each moment, from Iowa State's archive, one small request each: get_warnings.py <folder>"""
import datetime as dt
import json
import os
import sys
import time

import requests


def get(url):
    for k in range(6):
        try:
            r = requests.get(url, timeout=60)
            if r.status_code == 200:
                return r.text
        except requests.RequestException:
            pass
        time.sleep(15 * (k + 1))
    raise SystemExit("no answer: " + url)


if __name__ == "__main__":
    w = sys.argv[1]
    os.makedirs(f"{w}/warn", exist_ok=True)
    for m in json.load(open(f"{w}/drawn.json"))["moments"]:
        o = f"{w}/warn/{m['day']}.json"
        if not os.path.exists(o):
            x = get(f"https://mesonet.agron.iastate.edu/geojson/sbw.geojson?ts={dt.datetime.fromtimestamp(m['t'], dt.timezone.utc):%Y-%m-%dT%H:%MZ}")
            json.loads(x)
            open(o, "w").write(x)
            time.sleep(1)
    print("done")
