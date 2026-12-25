"""
Which moments the network learns from (PLAN.md), and which volumes they need. Tornadoes aren't read.

  python moments.py <days.txt> <out folder>      moments.parquet, jobs.json (one job a volume, with every look that needs it)
"""
import datetime as dt
import glob
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd

sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tornado-ahead"), os.environ["PATH1"] + "/tools/tornado-look"]
import base as B  # noqa: E402
import radar  # noqa: E402
import shapely  # noqa: E402
import truth  # noqa: E402
from storms import RADARS  # noqa: E402

UTC, KM = dt.timezone.utc, 111.195
LEVELS = (0.02, 0.05, 0.1, 0.2, 0.4)
BACK, NEAR_S, FAR_KM = (0, 480, 960, 1440), 240, 150
NEW_S = 110  # a volume that began so long ago can have its first two tilts out; what was really there is checked after reading


def warned(d):
    """Per row: the warning over the place ten minutes later (-1: none), how long it had been out by the row's time, and whether any was near it, 30 minutes back to 30 ahead."""
    war = truth.warnings(sorted(glob.glob(f"{B.WORK}/warn/*.zip")))
    seen, one = set(), []
    for w in war:
        if w["id"] not in seen:
            seen.add(w["id"])
            one.append(w)
    t0, t1 = np.array([w["t0"] for w in one]), np.array([w["t1"] for w in one])
    area = np.array([w["area"] for w in one])
    n = len(d)
    which, near = np.full(n, -1), np.zeros(n, bool)
    t = d.t.to_numpy()
    la, lo, e, nn = (d[c].to_numpy(float) for c in ("lat", "lon", "east", "north"))
    c = np.cos(np.radians(la))
    on = lambda s: shapely.points(lo + e * s / 1000 / KM / c, la + nn * s / 1000 / KM)
    late, now, end = on(600), on(0), on(1800)
    line = shapely.linestrings(np.stack([shapely.get_coordinates(on(-1800)), shapely.get_coordinates(now), shapely.get_coordinates(end)], 1))
    o = np.argsort(t)
    ts = t[o]
    for k in range(len(one)):
        a, b = np.searchsorted(ts, t0[k] - 1800), np.searchsorted(ts, t1[k] + 1800)
        if a == b:
            continue
        i = o[a:b]
        i = i[np.abs(la[i] - one[k]["area"].centroid.y) < 3]
        if not len(i):
            continue
        near[i[shapely.distance(line[i], area[k]) < 10 / KM]] = True
        j = i[(t[i] + 600 >= t0[k]) & (t[i] + 600 < t1[k])]
        j = j[shapely.contains(area[k], late[j]) & (which[j] < 0)]
        which[j] = k
    return d.assign(warning=which, out_s=np.where(which >= 0, t - t0[np.maximum(which, 0)], np.nan), near=near)


def pick(d, seed=0):
    r = np.random.default_rng(seed)
    yes = []
    for _, g in d[d.warning >= 0].groupby(["day", "storm", "warning"], sort=True):
        a, b = g.index[g.out_s < 0], g.index[g.out_s >= 0]
        got = [r.choice(a)] if len(a) else []
        inside = []
        for i in r.permutation(b):
            if len(inside) < 2 and all(abs(g.t[i] - g.t[j]) >= 300 for j in inside):
                inside.append(i)
        yes += got + inside
    y = d.loc[yes].assign(y=1)
    n = d[(d.warning < 0) & ~d.near]
    level = lambda q: np.digitize(q["first"], LEVELS)
    n = n.assign(half=n.t // 1800, y=0, level=level(n)).iloc[r.permutation(len(n))]
    # From 0.2 on, where marks begin, there are few: every no moment ten minutes apart (learn.py lets a storm count once).
    many = n[n.level >= 4].assign(ten=lambda q: q.t // 600).drop_duplicates(["day", "storm", "ten"]).drop(columns="ten")
    n = n.drop_duplicates(["day", "storm", "half"])
    y = y.assign(level=level(y))
    out = [y]
    for k in range(1, 4):
        out.append(n[n.level == k].head(int((y.level == k).sum())))
    out.append(many)
    return pd.concat(out).drop(columns="half").sort_values(["day", "storm", "t"]).reset_index(drop=True)


def distance(la, lo):
    a = np.array([RADARS[s] for s in RADARS])
    return np.hypot((a[:, 0] - la) * KM, (a[:, 1] - lo) * KM * np.cos(np.radians((a[:, 0] + la) / 2)))


NAMES = list(RADARS)
ICAO = {"JUA": "TJUA", "HKI": "PHKI", "HMO": "PHMO", "HKM": "PHKM", "HWA": "PHWA"}


def volumes(m):
    """Every moment's nearest radar that was working, and the four volumes. Which ones exist is all that is asked here."""
    near = [[NAMES[k] for k in np.argsort(q)[:3] if q[k] <= FAR_KM] for q in (distance(x.lat, x.lon) for x in m.itertuples())]
    lists = {}

    def load(k):
        if k not in lists:
            lists[k] = radar.volumes(ICAO.get(k[0], "K" + k[0]), k[1])
        return lists[k]

    days = lambda t: {dt.datetime.fromtimestamp(t + o, UTC).date() for o in (0, -max(BACK) - 900)}
    want = {(s[0], q) for s, t in zip(near, m.t) if s for q in days(t)}
    with ThreadPoolExecutor(24) as ex:
        list(ex.map(load, want))
    jobs, rows = {}, []
    for n, x in enumerate(m.itertuples()):
        got = None
        for s in near[n]:
            v = {}
            for q in days(x.t):
                v |= load((s, q))
            k = np.array(sorted(v))
            new = k[(k <= x.t - NEW_S) & (k > x.t - 900)] if len(k) else k
            if not len(new):
                continue  # not working: the next one
            starts = [new[-1]]
            for b in BACK[1:]:
                c = [q for q in k if abs(new[-1] - b - q) <= NEAR_S and q not in starts]
                starts.append(min(c, key=lambda q: abs(new[-1] - b - q)) if c else None)
            got = s, starts, int(((k > x.t - 3600) & (k <= x.t)).sum())
            break
        rows.append((got[0], float(distance(x.lat, x.lon)[NAMES.index(got[0])]), all(q is not None for q in got[1]), got[2]) if got else ("", np.nan, False, 0))
        if rows[-1][2]:
            for j, q in enumerate(got[1]):
                w = jobs.setdefault(v[q], {"key": v[q], "site": got[0], "start": int(q), "cells": []})
                w["cells"].append([n, j, round(x.t, 1), round(x.lat, 5), round(x.lon, 5), round(x.east, 2), round(x.north, 2)])
    m = m.assign(site=[r[0] for r in rows], km=[r[1] for r in rows], four=[r[2] for r in rows], volumes_hour=[r[3] for r in rows])
    return m, sorted(jobs.values(), key=lambda j: j["key"])


if __name__ == "__main__":
    days, out = open(sys.argv[1]).read().split(), sys.argv[2]
    shut = set(open(f"{B.PATH1}/tools/tornado-ai/closed-days.txt").read().split()) | set(open(f"{B.HERE}/../tornado-proof/compare-days.txt").read().split())
    assert not shut & set(days) and max(days) < "2023" and set(days) <= set(open(f"{B.DATA}/older-days.txt").read().split())
    os.makedirs(out, exist_ok=True)
    d = B.table("older-days.parquet", days, [])
    d = d[d["first"] >= LEVELS[0]].reset_index(drop=True)
    d = warned(d)
    print(len(d), "rows;", int((d.warning >= 0).sum()), "with a warning ten minutes later,", int((d.out_s < 0).sum()), "of them before it was out;", d.warning[d.warning >= 0].nunique(), "warnings")
    m = pick(d)
    print("picked", m.y.value_counts().to_dict(), "before it was out", int((m.out_s < 0).sum()))
    print(m.groupby(["level", "y"]).size().unstack())
    m, jobs = volumes(m)
    m.to_parquet(f"{out}/moments.parquet")
    json.dump(jobs, open(f"{out}/jobs.json", "w"))
    print("with four volumes", int(m.four.sum()), "by side", m.groupby("y").four.mean().round(3).to_dict(), ";", len(jobs), "volumes,", sum(len(j["cells"]) for j in jobs), "looks")
