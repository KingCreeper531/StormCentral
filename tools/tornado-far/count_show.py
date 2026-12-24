"""The first gate's tables from count.py's counts:  python count_show.py <work folder> [<missed_rows.json of path 1>]"""
import json
import sys

import numpy as np

work = sys.argv[1]
rows = json.load(open(f"{work}/count.json"))
if len(sys.argv) > 2:
    path1 = {str(r["id"]): r for r in json.load(open(sys.argv[2]))}
    rows = [r | {"p": path1[r["id"]]} for r in rows if r["id"] in path1]
    groups = {"all of path 1's days": lambda r: True, "found": lambda r: r["p"]["f"], "missed": lambda r: not r["p"]["f"], "missed, storm in the tables": lambda r: not r["p"]["f"] and r["p"]["storm"], "missed, storm in the tables, radar over 100 km": lambda r: not r["p"]["f"] and r["p"]["storm"] and r["p"]["near"] > 100, "missed EF2+": lambda r: not r["p"]["f"] and r["ef"] >= 2}
else:
    groups = {"all": lambda r: True, "since 2023": lambda r: r["day"] > "2023", "nearest radar within 60 km": lambda r: r["km"] <= 60, "60 to 100 km": lambda r: 60 < r["km"] <= 100, "over 100 km": lambda r: r["km"] > 100}


def younger(r):
    """Minutes by which the newest low scan is younger than the volume's look, over the half hour; None without either."""
    x = [(v - s) / 60 for v, s in zip(r.get("volume", []), r.get("scan", [])) if v is not None and s is not None]
    return x or None


for name, f in groups.items():
    x = [r for r in rows if f(r)]
    n = max(len(x), 1)
    share = lambda g: f"{100 * sum(bool(g(r)) for r in x) / n:.0f}"
    second = lambda lim: share(lambda r: len(r["radars"]) > 1 and r["radars"][1][1] <= lim)
    air = lambda lim: share(lambda r: any(d <= lim for _, d, _ in r["air"]))
    quick = lambda lim: share(lambda r: any(d <= lim and c >= 12 for _, d, c in r["air"]))
    closer = share(lambda r: r["air"] and r["air"][0][1] < min(r["km"], 90))
    y = [q for r in x if (q := younger(r))]
    last = [q[-1] for q in y]
    print(f"{name}: {len(x)} tornadoes; of 100")
    print(f"   A second radar within 100 km {second(100)}, 130 km {second(130)}, 150 km {second(150)}")
    print(f"   B airport radar within 60 km {air(60)}, 90 km {air(90)}; with a low scan every 2.5 minutes or less {quick(60)}, {quick(90)}; nearer than the weather radar {closer}")
    if y:
        a = [np.median([v for r in x for v in r.get(k, []) if v is not None]) / 60 for k in ("volume", "scan")]
        print(f"   C age of the newest look in the half hour, middle: {a[0]:.1f} min by volumes, {a[1]:.1f} by low scans; younger at touchdown by 1 minute or more {100 * np.mean([q >= 1 for q in last]):.0f}, by 2 or more {100 * np.mean([q >= 2 for q in last]):.0f}, by 4 or more {100 * np.mean([q >= 4 for q in last]):.0f}")
