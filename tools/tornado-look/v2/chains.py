"""
Storms by their rotation: cells of the radars' storm lists with rotation rank 3 or more (or a TVS), linked by movement as in
version 1, and at each ProbSevere file what was known then of the cell and of the outline it sits in.

  python chains.py <work folder> <out> <list of days> [processes] [lowest rank]     needs lists/ and ps/ in the work folder

A list counts from 7.5 minutes after its listed minute (the scan's start without its seconds), a ProbSevere file from its upload. The storm's
place now is its newest known cell, moved on with its own motion. The truth is the common judge's (../../tornado-proof).
"""
import json
import os
import pickle
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

import features as F
import objects as O

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import score as S  # noqa: E402
import storms  # noqa: E402
from truth import km, moved, places  # noqa: E402



def path(tor):
    """Every minute of every tornado: time, place, its number."""
    rows = []
    for k, q in enumerate(tor):
        t = np.unique(np.r_[np.arange(q["t0"], q["t1"] + 1, 60), [x for p in q["pieces"] for x in p[:2]]]).astype(float)
        rows += [r for r in zip(t, *places(q, t), [k] * len(t)) if r[1] == r[1]]
    p = np.array(sorted(rows), float).reshape(-1, 4)
    return p[:, 0], p[:, 1], p[:, 2], p[:, 3].astype(int)


RANK = int(sys.argv[5]) if __name__ == "__main__" and len(sys.argv) > 5 else 3  # idea 5 of round 4: 1
NEAR_KM = 10  # an outline this near counts as the storm's
AFTER_S = 600
LIST_S = 7.5 * 60


def eligible(d, rank=RANK):
    """Version 1's choice of cells (storms.eligible), with another rank and from the small tables."""
    d = d[d.NEXRAD.isin(storms.RADARS)]
    scans = {r: np.unique(g.to_numpy()) for r, g in d.groupby("NEXRAD").t}
    usual = d[d.SKNT > 0].groupby(["NEXRAD", "t"])[["DRCT", "SKNT"]].median()
    e = d[((d["rank"] >= rank) | d.tvs) & (d.RANGE <= storms.MAX_RANGE_KM)].copy()
    if not len(e):
        return e
    t, own_name = e.t.to_numpy(), e.NEXRAD.to_numpy()
    names = sorted(scans)
    # Is each radar working at each cell's time?
    works = np.zeros((len(names), len(e)), bool)
    for j, r in enumerate(names):
        s = scans[r]
        k = np.searchsorted(s, t)
        works[j] = (np.where(k < len(s), s[np.minimum(k, len(s) - 1)] - t, 1e9) <= storms.WORKING_S) | (np.where(k > 0, t - s[np.maximum(k - 1, 0)], 1e9) <= storms.WORKING_S)
    dist = np.stack([km(e.LAT.to_numpy(float), e.LON.to_numpy(float), *storms.RADARS[r]) for r in names])
    at = {r: j for j, r in enumerate(names)}
    own = dist[[at[r] for r in own_name], np.arange(len(e))]
    e = e[~(works & (dist < own - 0.5)).any(0)].sort_values(["t", "NEXRAD"], kind="stable")
    drct, sknt = e.DRCT.to_numpy(float).copy(), e.SKNT.to_numpy(float).copy()
    u = usual.reindex(pd.MultiIndex.from_arrays([e.NEXRAD, e.t])).to_numpy(float)
    new = ~(sknt > 0)
    drct[new], sknt[new] = np.nan_to_num(u[new, 0]), np.nan_to_num(u[new, 1])
    v = sknt * 0.000514444
    e["u"], e["v"] = -v * np.sin(np.radians(drct)), -v * np.cos(np.radians(drct))
    e["moves"] = ~new
    return e.rename(columns={"NEXRAD": "radar", "LAT": "lat", "LON": "lon"}).astype({"lat": float, "lon": float}).reset_index(drop=True)


def rows_of(D, e):
    """One row for each storm and file: (cell known then, first cell of its storm, row's time, place)."""
    files = np.array([(f[0], f[1]) for f in D.files if D.b - 2700 <= f[0] < D.b + 86400 + 900], float).reshape(-1, 2)
    files = files[np.argsort(files[:, 0])]
    out = []
    order = np.lexsort((e.t.to_numpy(), e.storm.to_numpy()))
    s = e.storm.to_numpy()[order]
    for g in np.split(order, np.flatnonzero(np.diff(s)) + 1):
        t = e.t.to_numpy()[g]
        k = np.flatnonzero((files[:, 1] >= t[0] + LIST_S) & (files[:, 1] <= t[-1] + LIST_S + AFTER_S))
        n = np.searchsorted(t + LIST_S, files[k, 1], side="right") - 1
        fresh = files[k, 1] - t[n] <= LIST_S + AFTER_S  # in a longer gap nobody knows that it goes on
        k, n = k[fresh], n[fresh]
        out.append(np.c_[np.full(len(k), e.storm.to_numpy()[g[0]]), k, g[n] if len(k) else [], n])
    a = np.concatenate(out).astype(int) if out else np.zeros((0, 4), int)
    return a, files


def outlines_near(D, when, lat, lon):
    """For each place at a file's time: (place, row of ProbSevere, km to the outline), all within NEAR_KM."""
    import shapely

    t = D.d["t"]
    order = np.argsort(t, kind="stable")
    ts = t[order]
    ring = D.ring
    flat = [np.asarray(r, float).reshape(-1, 2) / 100 for r in ring]
    box = np.array([[r[:, 1].min(), r[:, 1].max(), r[:, 0].min(), r[:, 0].max()] for r in flat]).reshape(-1, 4)
    A, B = [], []
    by = np.argsort(when, kind="stable")
    for g in np.split(by, np.flatnonzero(np.diff(when[by])) + 1):
        if not len(g):
            continue
        k = order[np.searchsorted(ts, when[g[0]]) : np.searchsorted(ts, when[g[0]], side="right")]
        if not len(k):
            continue
        la, lo = lat[g][:, None], lon[g][:, None]
        dy, dx = NEAR_KM / 111.195, NEAR_KM / (111.195 * np.cos(np.radians(la)))
        i, j = np.nonzero((box[k, 0] - dy <= la) & (la <= box[k, 1] + dy) & (box[k, 2] - dx <= lo) & (lo <= box[k, 3] + dx))
        A.append(g[i])
        B.append(k[j])
    if not A:
        return np.zeros(0, int), np.zeros(0, int), np.zeros(0)
    A, B = np.concatenate(A), np.concatenate(B)
    if not len(B):
        return A, B, np.zeros(0)
    n = np.array([len(flat[b]) for b in B])
    who = np.repeat(np.arange(len(B)), n)
    p = np.concatenate([flat[b] for b in B])
    c = np.cos(np.radians(lat[A]))[who]
    x = np.c_[(p[:, 0] - lon[A][who]) * 111.195 * c, (p[:, 1] - lat[A][who]) * 111.195]
    far = shapely.distance(shapely.polygons(shapely.linearrings(x, indices=who)), shapely.Point(0, 0))
    ok = far <= NEAR_KM
    return A[ok], B[ok], far[ok]


def right(tor, t, lat, lon, east, north):
    """Would a mark begun at t be right? As the common judge says it: it moves on with the storm's motion at that moment."""
    pt, pla, plo, _ = path(tor)
    y = np.zeros(len(t), bool)
    if not len(pt):
        return y
    near = np.flatnonzero(np.searchsorted(pt, t - S.BEFORE) < np.searchsorted(pt, t + S.AFTER, side="right"))
    for part in np.array_split(near, len(near) // 2000 + 1):
        d = pt - t[part][:, None]
        dy = (pla - lat[part][:, None]) * 111.195 - north[part][:, None] * d / 1000
        dx = (plo - lon[part][:, None]) * 111.195 * np.cos(np.radians(lat[part]))[:, None] - east[part][:, None] * d / 1000
        y[part] = ((d >= -S.BEFORE) & (d <= S.AFTER) & (dy**2 + dx**2 <= S.NEAR_KM**2)).any(1)
    return y


def build(work, day, tor):
    D = O.Day(f"{work}/ps", day, 1800)
    e = storms.link(eligible(pd.read_parquet(f"{work}/lists/{day}.parquet")))
    if not len(e) or not len(D.track):
        return None
    a, files = rows_of(D, e)
    if not len(a):
        return None
    track, k, cell, n = a.T
    t, up = files[k, 0], files[k, 1]
    c = {x: e[x].to_numpy() for x in e.columns}
    age = up - c["t"][cell]
    lat, lon = moved(c["lat"][cell], c["lon"][cell], c["u"][cell] * age, c["v"][cell] * age)
    x = {"c_rank": c["rank"][cell], "c_tvs": c["tvs"][cell], "c_vil": c["VIL"][cell], "c_top": c["TOP"][cell], "c_dbz": c["MAX_DBZ"][cell], "c_posh": c["POSH"][cell], "c_range": c["RANGE"][cell], "c_scans": np.minimum(n + 1, 20)}
    # The storm's cells known then, going back.
    order = np.lexsort((c["t"], c["storm"]))
    pos = np.empty(len(e), int)
    pos[order] = np.arange(len(e))
    top, tv, five, three, turned, first = (np.zeros(len(a)) for _ in range(6))
    top[:] = c["rank"][cell]
    prev15 = np.full(len(a), np.nan)
    for back in range(0, 12):
        ok = n >= back
        q = order[np.maximum(pos[cell] - back, 0)]
        old = c["t"][cell] - c["t"][q]
        ok &= old <= 1800
        r = c["rank"][q]
        top[ok] = np.maximum(top[ok], r[ok])
        tv += ok & c["tvs"][q]
        five += ok & (r >= 5)
        three += ok
        w = ok & (old >= 600) & np.isnan(prev15)
        prev15[w] = r[w]
    x |= {"c_rank_max30": top, "c_tvs_30": tv, "c_five_30": five, "c_seen_30": three, "c_rank_change": c["rank"][cell] - prev15, "c_age": np.minimum((up - c["t"][order[pos[cell] - n]]) / 60, 120)}
    x["c_speed"], x["c_moves"] = np.hypot(c["u"][cell], c["v"][cell]) * 1000, c["moves"][cell]
    # The outlines at or near the place: ProbTor as version 1 takes it, and the outline the storm belongs to.
    A, B, far = outlines_near(D, t, lat, lon)
    d = D.d
    ptor5, ptor10 = np.zeros(len(a)), np.zeros(len(a))
    np.maximum.at(ptor10, A, np.nan_to_num(d["ptor"][B]))
    m = far <= 5
    np.maximum.at(ptor5, A[m], np.nan_to_num(d["ptor"][B[m]]))
    best = np.lexsort((-np.nan_to_num(d["maxll"][B]), np.round(far), A))  # the nearest, of equal ones the strongest rotation
    one = best[np.r_[True, np.diff(A[best]) > 0]] if len(A) else best
    row = np.full(len(a), -1)
    row[A[one]] = B[one]
    has = row >= 0
    fx = F.table(D)
    for name, v in fx.items():
        x[name] = np.where(has, v[row], np.nan)
    gap = np.full(len(a), np.nan)
    gap[A[one]] = far[one]
    east, north = (lon - d["lon"][row]) * 111.195 * np.cos(np.radians(lat)), (lat - d["lat"][row]) * 111.195
    mu, mv = c["u"][cell], c["v"][cell]
    sp = np.maximum(np.hypot(mu, mv), 1e-4)
    x |= {"c_gap": gap, "c_middle": np.where(has, np.hypot(east, north), np.nan), "c_ahead": np.where(has, (east * mu + north * mv) / sp, np.nan), "c_right": np.where(has, (east * mv - north * mu) / sp, np.nan)}
    # Other rotating storms: in the same outline and within 40 km, and whether this one is the strongest.
    many, strongest, near40, near_rank = np.ones(len(a)), np.ones(len(a)), np.zeros(len(a)), np.zeros(len(a))
    by = np.argsort(k, kind="stable")
    for g in np.split(by, np.flatnonzero(np.diff(k[by])) + 1):
        rk = x["c_rank"][g].astype(float) + 10 * x["c_tvs"][g]
        dy, dx = (lat[g][:, None] - lat[g]) * 111.195, (lon[g][:, None] - lon[g]) * 111.195 * np.cos(np.radians(lat[g]))
        r = np.hypot(dy, dx)
        np.fill_diagonal(r, 1e6)
        near40[g] = (r <= 40).sum(1)
        near_rank[g] = np.where(r <= 40, rk[None, :], 0).max(1)
        same = (row[g][:, None] == row[g]) & (row[g] >= 0)
        many[g] = np.maximum(same.sum(1), 1)
        strongest[g] = 1 - (same & (rk[None, :] > rk[:, None])).sum(1) / many[g]
    x |= {"c_many": many, "c_strongest": strongest, "c_near40": near40, "c_near_rank": near_rank}
    east, north = c["u"][cell] * 1000, c["v"][cell] * 1000
    y = right(tor, up + O.CALC_S, lat, lon, east, north)
    cols = {c_: pa.array(np.asarray(v, np.float32)) for c_, v in x.items()}
    cols |= {"_y": pa.array(y), "_track": pa.array(track.astype(np.int32)), "_t": pa.array(t), "_up": pa.array(up), "_ptor": pa.array(ptor5.astype(np.float32)), "_ptor10": pa.array(ptor10.astype(np.float32)), "_lat": pa.array(lat), "_lon": pa.array(lon), "_east": pa.array(east), "_north": pa.array(north), "_id": pa.array(np.where(has, d["id"][row], -1))}
    cols["_tvs"] = pa.array(np.asarray(c["tvs"][cell], bool))
    return pa.table(cols).replace_schema_metadata({b"hits": pickle.dumps({}), b"there": str(D.there).encode(), b"cells": str(len(e)).encode()})


def one(a):
    work, out, day, tor = a
    o = f"{out}/{day}.parquet"
    if os.path.exists(o):
        return day, -1, 0
    if not (os.path.exists(f"{work}/lists/{day}.parquet") and os.path.exists(f"{work}/ps/{day}.parquet") and os.path.exists(f"{work}/ps/{O.dt.date.fromisoformat(day) + O.dt.timedelta(1)}.parquet")):
        return day, -2, 0
    t = build(work, day, tor)
    if t is None:
        return day, 0, 0
    pq.write_table(t, o + ".part", compression="zstd")
    os.rename(o + ".part", o)
    return day, t.num_rows, int(np.sum(t.column("_y").to_numpy()))


if __name__ == "__main__":
    work, out, days = sys.argv[1], sys.argv[2], open(sys.argv[3]).read().split()
    os.makedirs(out, exist_ok=True)
    tor = [] if os.environ.get("TRUTH") == "none" else O.tornadoes(work)  # none: no day's outcome is read, _y stays False
    by = lambda d: [q for q in tor if O.begins(d) - 14400 < q["t1"] and q["t0"] < O.begins(d) + 86400 + 14400]
    with Pool(int(sys.argv[4]) if len(sys.argv) > 4 else 3) as p:
        r = list(p.imap_unordered(one, [(work, out, d, by(d)) for d in days], chunksize=1))
    print(json.dumps({"days": sum(a[1] >= 0 for a in r), "rows": sum(max(a[1], 0) for a in r), "right": sum(a[2] for a in r), "missing": sum(a[1] == -2 for a in r)}))
