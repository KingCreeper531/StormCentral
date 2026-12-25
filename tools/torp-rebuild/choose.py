"""
Which volumes to read for the published form.

  python choose.py <storm events> <jobs folder> <out.jsonl> <years> [--dual]

All volumes of the paper's mix (see mix). --dual: only from the day on which the radar sends dual-polarisation data (found by halving, dual.json).
"""
import json
import os
import random
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

import level2
from reports import km, points, radars, reports


def quiet_hour(rep):
    """Hail and wind reports with no tornado anywhere in the country within an hour. The paper names no distance; read this way, its number of scans comes out (LOG.md)."""
    tor = rep[rep.kind == 0].sort_values("t0")
    b, last = tor.t0.to_numpy(), np.maximum.accumulate(tor.t1.to_numpy())
    i = np.searchsorted(b, rep.t1.to_numpy() + 3600, "right")
    return (rep.kind > 0).to_numpy() & ~((i > 0) & (last[np.maximum(i - 1, 0)] >= rep.t0.to_numpy() - 3600))


def mix(js, rep):
    """The volumes of the paper's mix: within 5 minutes of a tornado's point, or with a scan within 90 seconds of another report from a quiet hour."""
    names, at = zip(*radars().items())
    keep = {}
    # The Doppler cut's middle is about 35 seconds after the volume's begin.
    for kind, r, lo, hi in (("tor", rep[rep.kind == 0], 300, 300), ("other", rep[quiet_hour(rep)], 55, 125)):
        p = points(r)
        near = np.array(names)[np.stack([km(la, lo_, p.lat.to_numpy(), p.lon.to_numpy()) for la, lo_ in at], 1).argmin(1)]
        ts = {k: np.sort(v.to_numpy()) for k, v in p.t.groupby(near)}
        for j in js:
            t = ts.get(j["key"][11:15], np.array([]))
            if np.searchsorted(t, j["t"] + hi, "right") > np.searchsorted(t, j["t"] - lo):
                keep.setdefault(j["key"], set()).add(kind)
    return [j | {"tor": "tor" in keep[j["key"]], "w": 1.0} for j in js if j["key"] in keep]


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
    folder, where, out, years = a[0], a[1], a[2], a[3].split("-")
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
    js = mix(js, reports(folder, years))
    # In a mixed order, so that the first pieces are already a fair sample.
    random.Random(8).shuffle(js)
    with open(out, "w") as f:
        for j in js:
            f.write(json.dumps(j) + "\n")
    print(len(js), "volumes,", sum(j["tor"] for j in js), "of them near a tornado")
