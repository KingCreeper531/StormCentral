"""
Which volumes to read for the published form.

  python choose.py <storm events> <jobs folder> <out.jsonl> <years> <how many without a tornado> [--dual]

All volumes with a tornado's point within 5 minutes and 230 km of the radar, and a random part of the others, each with
"w": how many volumes it stands for. --dual: only from the day on which the radar sends dual-polarisation data (found by halving, dual.json).
"""
import json
import os
import random
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

import level2
from reports import km, points, radars, reports


def has_dual(key):
    for size in (400_000, 1_500_000):
        r = level2.get(f"{level2.BASE}/{key}", {"Range": f"bytes=0-{size - 1}"})
        if r is None:
            return None
        rays = level2.radials(level2.Stream(r.content).records)
        if len(rays) > 5:
            return any(b"RHO" in q[1] for q in rays)
    return None


def since(js):
    """The time of the first volume with dual polarisation of one radar's sorted volumes."""
    lo, hi = 0, len(js)
    while lo < hi:
        m = (lo + hi) // 2
        got, k = None, m
        while got is None and k < min(hi, m + 5):
            got = has_dual(js[k]["key"])
            k += 1
        if got:
            hi = m
        else:
            lo = m + 1
    return js[lo]["t"] if lo < len(js) else None


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    folder, where, out, years, many = a[0], a[1], a[2], a[3].split("-"), int(a[4])
    years = range(int(years[0]), int(years[-1]) + 1)
    js = [json.loads(l) for y in years for l in open(f"{where}/{y}.jsonl")]
    if "--dual" in sys.argv:
        name = f"{os.path.dirname(os.path.abspath(__file__))}/dual.json"
        if not os.path.exists(name):
            by = {}
            for j in js:
                if j["key"][:4] < "2014":
                    by.setdefault(j["key"][11:15], []).append(j)
            with ThreadPoolExecutor(12) as ex:
                got = dict(zip(sorted(by), ex.map(lambda r: since(sorted(by[r], key=lambda j: j["t"])), sorted(by))))
            json.dump(got, open(name, "w"), indent=0, sort_keys=True)
        first = json.load(open(name))
        n = len(js)
        js = [j for j in js if j["key"][:4] >= "2014" or (first.get(j["key"][11:15]) or 9e9) <= j["t"]]
        print("since dual polarisation:", len(js), "of", n)
    p = points(reports(folder, years))
    p = p[p.kind == 0].sort_values("t")
    t, la, lo, at = p.t.to_numpy(), p.lat.to_numpy(), p.lon.to_numpy(), radars()
    for j in js:
        s = slice(np.searchsorted(t, j["t"] - 300), np.searchsorted(t, j["t"] + 390))
        j["tor"] = bool(s.stop > s.start and (km(*at[j["key"][11:15]], la[s], lo[s]) <= 230).any())
    yes, no = [j for j in js if j["tor"]], [j for j in js if not j["tor"]]
    random.Random(7).shuffle(no)
    many = min(many, len(no))
    for j in yes:
        j["w"] = 1.0
    for j in no[:many]:
        j["w"] = len(no) / many
    js = yes + no[:many]
    # In a mixed order, so that the first pieces are already a fair sample.
    random.Random(8).shuffle(js)
    with open(out, "w") as f:
        for j in js:
            f.write(json.dumps(j) + "\n")
    print(len(yes), "with a tornado,", many, "of", len(no), "without")
