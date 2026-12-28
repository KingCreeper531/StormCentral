"""The flash flood warnings of a time (at most 30 days back: NOAA keeps gauge readings that long) with the river gauges inside.

python 1-warnings.py FOLDER 2026-11-29 2026-12-28
"""

import sys
import json, subprocess, concurrent.futures as cf

P = sys.argv[1].rstrip("/") + "/"
d = json.loads(
    subprocess.run(
        [
            "curl",
            "-s",
            "-m",
            "90",
            f"https://mesonet.agron.iastate.edu/geojson/sbw.py?sts={sys.argv[2]}T00:00Z&ets={sys.argv[3]}T00:00Z&phenomena=FF",
        ],
        capture_output=True,
    ).stdout
)
ff = [f for f in d["features"] if f["properties"]["phenomena"] == "FF"]


def inring(x, y, r):
    c = False
    for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def polys(g):
    return [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]


g = json.loads(subprocess.run(["curl", "-s", "-m", "240", "https://api.water.noaa.gov/nwps/v1/gauges"], capture_output=True).stdout)["gauges"]
json.dump(g, open(P + "gauges.json", "w"))
print(len(g), json.dumps(g[0])[:500])
out = []
for f in ff:
    P2 = polys(f["geometry"])
    xs = [p[0] for q in P2 for p in q[0]]
    ys = [p[1] for q in P2 for p in q[0]]
    i = [
        a["lid"]
        for a in g
        if min(xs) <= a["longitude"] <= max(xs)
        and min(ys) <= a["latitude"] <= max(ys)
        and any(inring(a["longitude"], a["latitude"], q[0]) for q in P2)
    ]
    p = f["properties"]
    out.append(
        dict(wfo=p["wfo"], id=p["eventid"], issue=p["issue"], expire=p["expire_utc"], gauges=i, geometry=f["geometry"], tag=p.get("floodtag_damage"))
    )
json.dump(out, open(P + "events.json", "w"))
print(
    len(out),
    "with gauges",
    sum(bool(o["gauges"]) for o in out),
    "pairs",
    sum(len(o["gauges"]) for o in out),
    "distinct",
    len({x for o in out for x in o["gauges"]}),
)
from collections import Counter

print(Counter(o["issue"][:10] + " " + o["wfo"] for o in out if o["gauges"]).most_common(60))
