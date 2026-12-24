"""
Which moments the network learns from (GATE.md), and which scans they need.

  python pick.py learn <out folder>      moments.parquet, jobs.json
"""
import datetime as dt
import json
import os
import sys
import types
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd

import base as B

sys.path[:0] = [f"{B.PATH1}/tools/tornado-look/v2", f"{B.PATH1}/tools/tornado-look"]
sys.modules.setdefault("train", types.ModuleType("train"))  # scan.py only needs it for its own tables, and it clashes with the common judge
UTC = dt.timezone.utc
READY_S, OLD_S = 135, 720  # a scan is taken for a moment if it began so long before; the real time is checked after reading


def learning():
    days = open(f"{B.DATA}/older-days.txt").read().split()
    shut = set(open(f"{B.PATH1}/tools/tornado-ai/closed-days.txt").read().split()) | set(open(f"{B.HERE}/../tornado-proof/compare-days.txt").read().split())
    assert not shut & set(days) and max(days) < "2023"
    d = B.labelled(B.table("older-days.parquet", days, []))
    d = d[d["first"] >= 0.02]
    r = np.random.default_rng(0)
    out = []
    for _, g in d[d.y == 1].groupby(["day", "storm"], sort=True):
        # Up to five, five minutes or more apart, spread at random over the time there is.
        got = []
        for i in r.permutation(len(g)):
            if len(got) < 5 and all(abs(g.t.iloc[i] - g.t.iloc[j]) >= 300 for j in got):
                got.append(i)
        out.append(g.iloc[sorted(got)])
    ever = d.groupby(["day", "storm"]).y.transform(lambda y: (y != 0).any())
    # One moment of each ordinary storm, drawn at random, never its peak on purpose: before a peak everything rises, and the
    # network would learn "getting stronger = ordinary".
    o = d[~ever].sort_values(["day", "storm", "t"], kind="stable")
    high = o.groupby(["day", "storm"])["first"].transform("max") >= 0.05
    draw = lambda q: q.iloc[r.permutation(len(q))].drop_duplicates(["day", "storm"]).sort_values(["day", "storm"])
    sure, rest = draw(o[o["first"] >= 0.05]), draw(o[~high])
    out += [sure, rest.iloc[np.sort(r.choice(len(rest), min(1800, len(rest)), replace=False))]]
    return pd.concat(out, ignore_index=True)


def scans(m, path):
    """For each moment up to three scans of one radar: the newest that could be there, and those nearest to 6 and 12 minutes before it."""
    import scan
    from compare import nearest

    fs, jobs = scan.Files(), {}
    lists = {}

    def near(x):
        dist = scan.km(scan.SLAT, scan.SLON, x.lat, x.lon)
        return [int(s) for s in np.argsort(dist)[:3] if dist[s] <= 150]

    want = {(s, dt.datetime.fromtimestamp(x.t + o, UTC).date()) for x in m.itertuples() for s in near(x)[:1] for o in (0, -1700)}

    def load(k):
        s, d = k
        v = fs.volumes(scan.SITES[s], d)
        lists[k] = v, [fs.level3(scan.SITES[s], c, d, len(v)) for c in scan.VELOCITY]

    with ThreadPoolExecutor(24) as ex:
        list(ex.map(load, want))
    print("listed", len(want), "radar days", flush=True)

    def files(s, t):
        v, l3 = {}, [{}, {}]
        for d in {dt.datetime.fromtimestamp(t + o, UTC).date() for o in (0, -1700)}:
            if (s, d) not in lists:
                load((s, d))
            a, b = lists[s, d]
            v = {**v, **a}
            l3 = [{**x, **y} for x, y in zip(l3, b)]
        return v, l3

    number, rows = {}, []
    for n, x in enumerate(m.itertuples()):
        picked = [-1, -1, -1]
        for s in near(x):
            v, l3 = files(s, x.t)
            guide = lambda k: [nearest(f, k) for f in l3]
            k = np.array(sorted(v))
            new = k[(k <= x.t - READY_S) & (k > x.t - OLD_S)] if len(k) else k
            if not len(new):
                continue  # this radar isn't working: the next nearest
            new = [q for q in new[::-1] if all(guide(q)) and max(f[1] for f in guide(q)) + 40 <= x.t][:1]
            if not new:
                break
            starts = [new[0]]
            for back in (360, 720):
                c = [q for q in k if abs(new[0] - back - q) <= 180 and q not in starts and all(guide(q)) and max(f[1] for f in guide(q)) + 40 <= x.t]
                starts.append(min(c, key=lambda q: abs(new[0] - back - q)) if c else None)
            for j, q in enumerate(starts):
                if q is None:
                    continue
                if v[q] not in jobs:
                    jobs[v[q]] = {"key": v[q], "start": int(q), "vel": [f[0] for f in guide(q)], "cells": []}
                back = x.t - 30 - q
                la = x.lat - x.north * back / 1000 / B.J.KM
                lo = x.lon - x.east * back / 1000 / (B.J.KM * np.cos(np.radians(x.lat)))
                az, far = scan.bearing(scan.SLAT[s], scan.SLON[s], la, lo)
                jobs[v[q]]["cells"].append([n, j, round(float(az), 2), int(far * 1000), round(x.east, 2), round(x.north, 2)])
                picked[j] = int(q)
            number[n] = scan.SITES[s], float(scan.km(scan.SLAT[s], scan.SLON[s], x.lat, x.lon))
            break
        rows.append(picked)
    m = m.assign(scan0=[r[0] for r in rows], scan1=[r[1] for r in rows], scan2=[r[2] for r in rows], site=[number.get(n, ("", np.nan))[0] for n in range(len(m))], km=[number.get(n, ("", np.nan))[1] for n in range(len(m))])
    m.to_parquet(f"{path}/moments.parquet")
    json.dump(sorted(jobs.values(), key=lambda j: j["key"]), open(f"{path}/jobs.json", "w"))
    return m, jobs


if __name__ == "__main__":
    what, path = sys.argv[1:]
    os.makedirs(path, exist_ok=True)
    m = learning() if what == "learn" else __import__("gate_rows").rows()
    print(len(m), "moments:", m.y.value_counts().to_dict(), "; storms", m.groupby(["day", "storm"]).ngroups, "; tornadoes to come", m[m.y == 1].who.nunique(), flush=True)
    m, jobs = scans(m, path)
    print("with a scan", int((m.scan0 >= 0).sum()), ", with three", int((m.scan2 >= 0).sum()), ";", len(jobs), "scans,", sum(len(j["cells"]) for j in jobs.values()), "looks")
