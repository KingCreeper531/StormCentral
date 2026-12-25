"""
Small hail now, large within half an hour?   python grow.py <folder> <year>…   ->  <folder>/grow-<year>.parquet
A row per storm and class of size (0.50 or less, 0.75, 1.00): the share of its moments that grow.
"""
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

import visits as V

T, km = V.T, V.km
CLASS = [0.6, 0.9]
GOALS = {"own15_30": (1.5, 30), "g15_15": (1.5, 15), "g15_30": (1.5, 30), "g15_60": (1.5, 60), "g10_30": (1.0, 30), "g20_30": (2.0, 30)}


def grid(folder):
    """People within 10 km, on a grid of 0.05 degrees."""
    p = pd.read_csv(f"{folder}/people.txt", encoding="utf-8-sig")
    tree, n = cKDTree(T.xyz(p.LATITUDE.to_numpy(float), p.LONGITUDE.to_numpy(float))), p.POPULATION.to_numpy(float)
    la, lo = np.arange(24, 50.01, 0.05), np.arange(-126, -65.9, 0.05)
    a, o = np.meshgrid(la, lo, indexing="ij")
    near = tree.query_ball_point(T.xyz(a.ravel(), o.ravel()), 10.0, workers=4)
    return np.array([n[i].sum() if i else 0 for i in near]).reshape(a.shape)


def follow(s):
    """The storm in which each storm goes on under a new number, or -1."""
    out = np.full(len(s.a), -1)
    o = np.argsort(s.t0, kind="stable")
    t0, la, lo = s.t0[o], s.la[s.a][o], s.lo[s.a][o]
    i, j = np.searchsorted(t0, s.t1, "right"), np.searchsorted(t0, s.t1 + 900, "right")
    for k in np.flatnonzero(j > i):
        w = slice(i[k], j[k])
        near = np.flatnonzero((np.abs(la[w] - s.la[s.b[k] - 1]) < 0.5) & (np.abs(lo[w] - s.lo[s.b[k] - 1]) < 0.6))
        if len(near):
            z = near + i[k]
            d = km(*s.at(k, t0[z]), la[z], lo[z])
            if d.min() <= 10:
                out[k] = o[z[d.argmin()]]
    return out


def ground(s, r):
    """Reports of 1.5 inches or more at the storm nearest to them (within 10 km now, 5 or 10 minutes before)."""
    got = {}
    for q in r.itertuples():
        best = (T.NEAR + 1e-9, -1)
        for j in np.flatnonzero((s.t0 <= q.t) & (s.t1 >= q.t - 1200) & (np.abs(s.la[s.a] - q.lat) < 3) & (np.abs(s.lo[s.a] - q.lon) < 4)):
            for back in (0, 300, 600):
                w = q.t - back
                if s.t0[j] <= w <= s.t1[j] + 600:
                    d = float(km(*s.at(j, [w]), q.lat, q.lon)[0])
                    if d < best[0]:
                        best = (d, j)
        if best[1] >= 0:
            got.setdefault(best[1], []).append(q.t)
    return got


def day(a):
    d, c, begin, r = a
    s = V.Storms(c)
    nxt, hail = follow(s), ground(s, r)
    n = len(s.t)
    f = {k: np.zeros(n, bool) for k in GOALS}
    rep = np.zeros(n, bool)
    # Large storms, and what leads to them.
    big = s.top >= 1.0
    lead = big.copy()
    lead[list(hail)] = True
    for _ in range(4):
        w = nxt >= 0
        lead[w] |= lead[nxt[w]]
    for j in np.flatnonzero(lead):
        i = np.arange(s.a[j], s.b[j])
        chain, k = [j], nxt[j]
        while k >= 0 and len(chain) < 5 and k not in chain:
            chain.append(k)
            k = nxt[k]
        t = np.concatenate([s.t[s.a[k]:s.b[k]] for k in chain])
        z = np.concatenate([s.size[s.a[k]:s.b[k]] for k in chain])
        own = len(i)
        x = np.sort(np.concatenate([hail.get(k, []) for k in chain]))
        for m, q in enumerate(i):
            for g, (size, wait) in GOALS.items():
                w = slice(m + 1, own if g.startswith("own") else None)
                f[g][q] = bool(((t[w] <= t[m] + wait * 60) & (z[w] >= size - 0.01)).any())
            rep[q] = bool(((x > t[m]) & (x <= t[m] + 1800)).any())
    # Bigger than 15 minutes before?
    up = np.full(n, -1)
    for back in range(1, 6):
        e = np.arange(n) - back
        ok = (e >= 0) & (up < 0)
        ok[ok] = s.k[e[ok]] == s.k[ok]
        gap = np.where(ok, s.t - s.t[np.maximum(e, 0)], 0)
        w = ok & (gap >= 720) & (gap <= 1200)
        up[w] = (s.size[w] > s.size[e[w]]).astype(int)
    # Never 1.5 inches before, under this number?
    big = np.cumsum(s.size >= 1.49)
    before = big - (big[s.a] - (s.size[s.a] >= 1.49))[s.k]
    keep = (s.size <= 1.01) & (s.size > 0) & (s.t >= begin) & (s.t < begin + 86400)
    if not keep.any():
        return pd.DataFrame()
    la, lo = np.clip(((s.la - 24) / 0.05).round().astype(int), 0, PEOPLE.shape[0] - 1), np.clip(((s.lo + 126) / 0.05).round().astype(int), 0, PEOPLE.shape[1] - 1)
    q = pd.DataFrame(dict(storm=s.k, c=np.searchsorted(CLASS, s.size), n=1, lat=s.la, lon=s.lo, t=s.t, **f, rep=rep, many=PEOPLE[la, lo] >= 10_000, up=up, before=before))[keep]
    q["rep_many"] = q.rep & q.many
    for v, name in ((1, "up"), (0, "flat")):
        q[f"n_{name}"] = q.up == v
        q[f"g_{name}"] = q.g15_30 & (q.up == v)
    q["n_new"] = q.before == 0
    q["g_new"] = q.g15_30 & (q.before == 0)
    for g in list(GOALS):
        q[f"fake_{g}"] = q[g].mean()
    how = {k: "mean" for k in [*GOALS, "lat", "lon", "t"]} | {k: "sum" for k in ("n", "many", "rep_many", "n_up", "g_up", "n_flat", "g_flat", "n_new", "g_new")} | {"fake_g15_30": "first"}
    return q.groupby(["storm", "c"]).agg(how).reset_index().assign(day=d)


if __name__ == "__main__":
    folder, *ys = sys.argv[1:]
    PEOPLE = grid(folder)
    R = T.reports(folder)
    R = R[R["size"] >= 1.5]
    print("reports", len(R), flush=True)
    for y in ys:
        work = [(d, c, b, R[(R.t >= b) & (R.t < b + 86400 + 3600)]) for d, c, b in V.jobs(T.cells(folder, y), V.days(y), 2)]
        with Pool(4) as p:
            got = p.map(day, work, chunksize=2)
        o = pd.concat([g for g in got if len(g)], ignore_index=True)
        for k in o.select_dtypes("float64"):
            o[k] = o[k].astype("float32")
        o.to_parquet(f"{folder}/grow-{y}.parquet")
        print(y, len(got), "days,", len(o), "rows,", int(o.n.sum()), "moments", flush=True)
