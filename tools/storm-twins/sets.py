"""
The sets of the main run (PLAN.md): a tornado storm at zero and all quiet storms of the day that could have made a tornado.
From storm lists and tornado records only; no sign is computed. Debris, storm type and tropical cyclones come later.

  python sets.py <work> <list of days> <tornadoes.pkl> <out.parquet> [processes]
"""
import os
import pickle
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import chains as C
import moments as M
import pool as P
import storms
from truth import km, moved, places

SHIFTS = sorted(range(-60, 61, 5), key=lambda m: (abs(m), m))  # minutes from zero, the nearest first


def reach(r):
    """The nearest radar that has the place 25 to 100 km away: name and distance."""
    d = km(P.SL[:, 0], P.SL[:, 1], r["lat"], r["lon"])
    d = np.where((d >= 25) & (d <= 100), d, 1e9)
    k = int(np.argmin(d))
    return (P.SITES[k], float(d[k])) if d[k] < 1e9 else (None, np.nan)


def quiet_at(h, now, until, p, c40):
    """The storm at a moment if it qualifies: strong, old enough, in range, alive at `until`, no tornado up to 30 minutes after."""
    z = P.at_clock(h, now)
    if z is None:
        return None
    site, far = reach(z)
    if site is None:
        return None
    w = (p[:, 0] > now - 7200) & (p[:, 0] < until + 1800)
    y, x = moved(z["lat"], z["lon"], z["u"] * (p[w, 0] - now), z["v"] * (p[w, 0] - now))
    if w.any() and (km(y, x, p[w, 1], p[w, 2]) <= P.CLEAR).any():
        return None
    if not P.alive(z, now - 1800, c40) or not P.alive(z, until, c40):
        return None
    return z | dict(radar=site, range=far, age=P.age(z, c40))


def day(a):
    work, d, tor = a
    cells = pd.read_parquet(f"{work}/lists/{d}.parquet")
    e = C.eligible(cells)
    if not len(e) or not tor:
        return []
    e = storms.link(e).sort_values(["storm", "t"])
    c40, p = cells[cells.MAX_DBZ >= 40], M.path(tor)
    ch = {s: g for s, g in e.groupby("storm") if ((g["rank"] >= P.RANK) | g.tvs).any()}
    all_, done, out, kept = {s: g for s, g in e.groupby("storm")}, set(), [], {}
    for q in tor:
        T = float(q["t0"])
        tla, tlo = (float(z[0]) for z in places(q, np.array([T])))
        best = None
        for s, g in all_.items():
            if g.t.iloc[0] <= T and g.t.iloc[-1] >= T - 2700:
                y, x = M.at(g, [T])
                f = float(km(y[0], x[0], tla, tlo))
                if f <= P.NEAR and (best is None or f < best[0]):
                    best = (f, s)
        if best is None or best[1] in done:
            continue
        g = all_[best[1]]
        w = (p[:, 0] < T) & (p[:, 0] > T - 7200)
        y, x = M.at(g, p[w, 0])
        if w.any() and (km(y, x, p[w, 1], p[w, 2]) <= P.CLEAR).any():
            continue
        done.add(best[1])
        zero = T - P.LEAD
        r = P.at_clock(g, zero)
        if r is None or not P.alive(r, zero - 1800, c40):
            continue
        site, far = reach(r)
        if site is None:
            continue
        ev = f"{d}-{best[1]}"
        rows = []
        for s, h in ch.items():
            if s == best[1] or h.t.iloc[0] > zero + 3600 or h.t.iloc[-1] < zero - 4200:
                continue
            for m in SHIFTS:
                now = zero + 60 * m
                key = (s, now, T)
                if key not in kept:
                    kept[key] = quiet_at(h, now, max(T, now + P.LEAD), p, c40)
                z = kept[key]
                if z is not None:
                    gap = float(km(z["lat"], z["lon"], r["lat"], r["lon"]))
                    if gap >= 20:
                        rows.append(z | dict(shift=m, gap=gap, tor=False))
                    break
        rows.append(r | dict(radar=site, range=far, age=P.age(r, c40), shift=0, gap=0.0, tor=True))
        out += [z | dict(set=ev, day=d, T=T, ef=q["ef"], tor_id=q["id"], name=f"{d}-{z['storm']}-{int(z['t'] // 60 % 1440)}") for z in rows]
    return out


if __name__ == "__main__":
    work, listed, tors, out = sys.argv[1:5]
    by = {}
    for q in pickle.load(open(tors, "rb")):
        by.setdefault(q["day"], []).append(q)
    days = [d for d in open(listed).read().split() if os.path.exists(f"{work}/lists/{d}.parquet") and d in by]
    with Pool(int(sys.argv[5]) if len(sys.argv) > 5 else 3) as pool:
        m = pd.DataFrame([z for x in pool.imap_unordered(day, [(work, d, sorted(by[d], key=lambda q: q["t0"])) for d in days]) for z in x])
    m.to_parquet(out)
    n = m[~m.tor].groupby("set").size()
    print(len(days), "days; tornado storms", int(m.tor.sum()), "; sets with a quiet storm", len(n), "on", m[m.set.isin(n.index)].day.nunique(), "days; quiet per set", n.describe()[["25%", "50%", "75%", "max"]].to_dict(), "; different quiet moments", m[~m.tor].name.nunique(), "; tornadoes on these days", sum(len(by[d]) for d in days))
