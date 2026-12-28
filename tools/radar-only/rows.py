"""
Storms from the radars' storm lists alone: path 1's cells and links (tornado-look/v2/chains.py), and every 2 minutes what was known then.

  python rows.py <lists> <out> <days.txt> [processes]      one <day>.parquet each

A list counts 7.5 minutes after its minute. The columns are chains.py's own, less all that comes from ProbSevere's outlines.
There a row came with each ProbSevere file, about every 2 minutes; here with every even minute.
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import files  # noqa: F401  (sets the path)
import chains
import objects as O
import storms

STEP, CALC_S = 120, 30
C = ["c_rank", "c_tvs", "c_vil", "c_top", "c_dbz", "c_posh", "c_range", "c_scans", "c_rank_max30", "c_tvs_30", "c_five_30", "c_seen_30", "c_rank_change", "c_age", "c_speed", "c_moves", "c_near40", "c_near_rank"]


def table(lists, day):
    e = storms.link(chains.eligible(pd.read_parquet(f"{lists}/{day}.parquet")))
    if not len(e):
        return None
    b = O.begins(day)
    times = np.arange(b - 2700, b + 86400 + 900, STEP, float)
    out, order = [], np.lexsort((e.t.to_numpy(), e.storm.to_numpy()))
    s = e.storm.to_numpy()[order]
    for g in np.split(order, np.flatnonzero(np.diff(s)) + 1):
        t = e.t.to_numpy()[g]
        k = np.flatnonzero((times >= t[0] + chains.LIST_S) & (times <= t[-1] + chains.LIST_S + chains.AFTER_S))
        n = np.searchsorted(t + chains.LIST_S, times[k], side="right") - 1
        fresh = times[k] - t[n] <= chains.LIST_S + chains.AFTER_S
        k, n = k[fresh], n[fresh]
        out.append(np.c_[np.full(len(k), e.storm.to_numpy()[g[0]]), k, g[n] if len(k) else [], n])
    track, k, cell, n = np.concatenate(out).astype(int).T
    now, c = times[k], {x: e[x].to_numpy() for x in e.columns}
    if not len(now):
        return None
    age = now - c["t"][cell]
    lat, lon = storms.moved(c["lat"][cell], c["lon"][cell], c["u"][cell] * age, c["v"][cell] * age)
    pos = np.empty(len(e), int)
    pos[order] = np.arange(len(e))
    top, tv, five, three = c["rank"][cell].astype(float), *(np.zeros(len(now)) for _ in range(3))
    prev = np.full(len(now), np.nan)
    for back in range(12):
        q = order[np.maximum(pos[cell] - back, 0)]
        old = c["t"][cell] - c["t"][q]
        ok, r = (n >= back) & (old <= 1800), c["rank"][q]
        top[ok] = np.maximum(top[ok], r[ok])
        tv, five, three = tv + (ok & c["tvs"][q]), five + (ok & (r >= 5)), three + ok
        w = ok & (old >= 600) & np.isnan(prev)
        prev[w] = r[w]
    x = {"c_rank": c["rank"][cell], "c_tvs": c["tvs"][cell], "c_vil": c["VIL"][cell], "c_top": c["TOP"][cell], "c_dbz": c["MAX_DBZ"][cell], "c_posh": c["POSH"][cell], "c_range": c["RANGE"][cell], "c_scans": np.minimum(n + 1, 20)}
    x |= {"c_rank_max30": top, "c_tvs_30": tv, "c_five_30": five, "c_seen_30": three, "c_rank_change": c["rank"][cell] - prev, "c_age": np.minimum((now - c["t"][order[pos[cell] - n]]) / 60, 120)}
    x |= {"c_speed": np.hypot(c["u"][cell], c["v"][cell]) * 1000, "c_moves": c["moves"][cell]}
    near, rank = np.zeros(len(now)), np.zeros(len(now))
    by = np.argsort(k, kind="stable")
    for g in np.split(by, np.flatnonzero(np.diff(k[by])) + 1):
        rk = x["c_rank"][g].astype(float) + 10 * x["c_tvs"][g]
        dy, dx = (lat[g][:, None] - lat[g]) * 111.195, (lon[g][:, None] - lon[g]) * 111.195 * np.cos(np.radians(lat[g]))
        r = np.hypot(dy, dx)
        np.fill_diagonal(r, 1e6)
        near[g], rank[g] = (r <= 40).sum(1), np.where(r <= 40, rk[None, :], 0).max(1)
    x |= {"c_near40": near, "c_near_rank": rank}
    d = pd.DataFrame({k_: np.asarray(v, np.float32) for k_, v in x.items()})
    return d.assign(day=day, storm=track.astype(np.int32), t=now, lat=lat, lon=lon, east=c["u"][cell] * 1000, north=c["v"][cell] * 1000).sort_values(["storm", "t"], kind="stable").reset_index(drop=True)


def one(a):
    lists, out, day = a
    f = f"{out}/{day}.parquet"
    if not os.path.exists(f):
        d = table(lists, day)
        if d is None:
            d = pd.DataFrame(columns=[*C, "day", "storm", "t", "lat", "lon", "east", "north"])
        d.to_parquet(f + ".part")
        os.rename(f + ".part", f)
    return day


if __name__ == "__main__":
    import which_days as D

    lists, out, listed, *n = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    ds = D.may_read(open(listed).read().split())
    with Pool(int(n[0]) if n else 4) as p:
        for d in p.imap_unordered(one, [(lists, out, d) for d in ds], chunksize=4):
            pass
    print(len(ds), "days")
