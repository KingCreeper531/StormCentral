"""Places to stand at: the middle of every nth warning, and points just inside and just outside its line. python places.py <truth.json> <n> <out.json>"""
import json
import sys

from shapely.geometry import Point, Polygon

ZONE = {"EDT": "America/New_York", "EST": "America/New_York", "CDT": "America/Chicago", "CST": "America/Chicago", "MDT": "America/Denver", "MST": "America/Denver", "PDT": "America/Los_Angeles", "PST": "America/Los_Angeles"}
ev = [e for e in json.load(open(sys.argv[1])) if e["spans"] and e["spans"][0]["spoken"] and e["spans"][0]["ring"]]
out = []
for i, e in enumerate(ev):
    hot = any(s["emergency"] for s in e["spans"])
    if i % int(sys.argv[2]) and not hot:
        continue
    s = e["spans"][-1 if hot else 0]
    g = Polygon(s["ring"]).buffer(0)
    if g.is_empty:
        continue
    p = g.representative_point()
    edge = g.exterior if g.geom_type == "Polygon" else max(g.geoms, key=lambda x: x.area).exterior
    q = edge.interpolate(0.37, normalized=True)
    for name, (x, y) in (("middle", (p.x, p.y)), ("edge", (q.x + 0.004, q.y + 0.002))):
        out.append(dict(id=f"{e['key']} {name}", name=f"Town{len(out)}", lat=round(y, 4), lon=round(x, 4), tz=ZONE[s["spoken"][1]], hot=hot))
json.dump(out, open(sys.argv[3], "w"))
print(len(out), "places,", sum(p["hot"] for p in out), "at emergencies")
