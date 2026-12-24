"""
The count, first half (PLAN.md): tornado storms at zero, 30 minutes before their first tornado, and the quiet storms that
share a radar and the clock with them. From storm lists and tornado records only.

  python pool.py <work> <list of days> <tornadoes.pkl> <out.parquet> [processes]

Strong rotation: rank 5 or more, or a TVS, in the 30 minutes before zero. Alive: the list has a cell of 40 dBZ or more
within 10 km of the storm's way. Not checked here: the storm's type, debris, tropical cyclones.
"""
import json
import os
import pickle
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import chains as C
import moments as M
import storms
from truth import km, moved, places

LEAD, NEAR, CLEAR = 1800, 10, 25
RANK = int(os.environ.get("RANK", 5))  # weaker only to see what the limit costs
SITES = sorted(storms.RADARS)
SL = np.array([storms.RADARS[s] for s in SITES], float)


def alive(r, t, cells):
    """Is there a cell of 40 dBZ or more within 10 km of the place at time t, in lists up to 7 minutes away?"""
    q = cells[(cells.t >= t - 420) & (cells.t <= t + 420)]
    la, lo = moved(r["lat"], r["lon"], r["u"] * (t - r["t"]), r["v"] * (t - r["t"]))
    la, lo = moved(la, lo, r["u"] * (q.t.to_numpy(float) - t), r["v"] * (q.t.to_numpy(float) - t))
    return bool(len(q) and (km(la, lo, q.LAT.to_numpy(float), q.LON.to_numpy(float)) <= NEAR).any())


def age(r, cells):
    """How many minutes back a cell of 40 dBZ is found on the storm's way, in steps of 10, at most 120."""
    k = 0
    while k < 120 and alive(r, r["t"] - (k + 10) * 60, cells):
        k += 10
    return k


def at_clock(g, zero):
    """The chain at the clock time, or None: known in the 10 minutes before, strong rotation in the 30 minutes before."""
    b = g[(g.t <= zero) & (g.t > zero - 1800)]
    if not len(b) or zero - b.t.iloc[-1] > 600 or not ((b["rank"] >= RANK) | b.tvs).any():
        return None
    u, v = float(b.u.median()), float(b.v.median())
    d = zero - b.t.iloc[-1]
    la, lo = moved(b.lat.iloc[-1], b.lon.iloc[-1], u * d, v * d)
    return dict(t=float(zero), lat=float(la), lon=float(lo), u=u, v=v, turning=(zero - float(g.t.iloc[0])) / 60, rank30=int(b["rank"].max()), storm=int(b.storm.iloc[0]))


def day(a):
    work, d, tor = a
    n = dict(day=d, tornadoes=len(tor), first=0, strong=0, old=0, range=0, with_quiet=0)
    cells = pd.read_parquet(f"{work}/lists/{d}.parquet")
    e = C.eligible(cells)
    if not len(e):
        return n, []
    e = storms.link(e).sort_values(["storm", "t"])
    c40 = cells[cells.MAX_DBZ >= 40]
    p = M.path(tor)
    ch = {s: g for s, g in e.groupby("storm")}
    ends = {s: (g.t.iloc[0], g.t.iloc[-1]) for s, g in ch.items()}
    done, out = set(), []
    for q in tor:
        T = q["t0"]
        tla, tlo = (float(z[0]) for z in places(q, np.array([float(T)])))
        best = None
        for s, g in ch.items():
            if ends[s][0] > T or ends[s][1] < T - 2700:
                continue
            y, x = M.at(g, [T])
            f = float(km(y[0], x[0], tla, tlo))
            if f <= NEAR and (best is None or f < best[0]):
                best = (f, s)
        if best is None or best[1] in done:
            continue
        g = ch[best[1]]
        w = (p[:, 0] < T) & (p[:, 0] > T - 7200)
        y, x = M.at(g, p[w, 0])
        if w.any() and (km(y, x, p[w, 1], p[w, 2]) <= CLEAR).any():
            continue
        done.add(best[1])
        n["first"] += 1
        zero = T - LEAD
        r = at_clock(g, zero)
        if r is None:
            continue
        n["strong"] += 1
        if not alive(r, zero - 1800, c40):
            continue
        n["old"] += 1
        dt_ = km(SL[:, 0], SL[:, 1], r["lat"], r["lon"])
        if not ((dt_ >= 25) & (dt_ <= 100)).any():
            continue
        n["range"] += 1
        quiet = []
        for s, h in ch.items():
            if s == best[1] or ends[s][0] > zero or ends[s][1] < zero - 600:
                continue
            z = at_clock(h, zero)
            if z is None:
                continue
            gap = float(km(z["lat"], z["lon"], r["lat"], r["lon"]))
            if not 20 <= gap <= 200:
                continue
            # No tornado within 25 km of its way, from two hours before zero to 30 minutes after T.
            w = (p[:, 0] > zero - 7200) & (p[:, 0] < T + 1800)
            y, x = moved(z["lat"], z["lon"], z["u"] * (p[w, 0] - zero), z["v"] * (p[w, 0] - zero))
            if w.any() and (km(y, x, p[w, 1], p[w, 2]) <= CLEAR).any():
                continue
            if not alive(z, zero - 1800, c40) or not alive(z, T, c40):
                continue
            dq = km(SL[:, 0], SL[:, 1], z["lat"], z["lon"])
            both = np.flatnonzero((dt_ >= 25) & (dt_ <= 100) & (dq >= 25) & (dq <= 100))
            if not len(both):
                continue
            # The shared radar that sees both from the most equal distance.
            k = both[np.argmin(np.abs(dt_[both] - dq[both]))]
            quiet.append(z | dict(age=age(z, c40), radar=SITES[k], range=float(dq[k]), tor_range=float(dt_[k]), gap=gap))
        n["with_quiet"] += bool(quiet)
        ev = f"{d}-{best[1]}"
        base = dict(event=ev, day=d, T=float(T), ef=q["ef"], tor_id=q["id"])
        for z in quiet:
            out.append(base | z | dict(tor=False, name=f"{ev}-{z['storm']}"))
        for k in {z["radar"] for z in quiet}:
            f = next(z["tor_range"] for z in quiet if z["radar"] == k)
            out.append(base | r | dict(age=age(r, c40), tor=True, radar=k, range=f, tor_range=f, gap=0.0, name=f"{ev}-T-{k}"))
    return n, out


if __name__ == "__main__":
    work, listed, tors, out = sys.argv[1:5]
    by = {}
    for q in pickle.load(open(tors, "rb")):
        by.setdefault(q["day"], []).append(q)
    days = [d for d in open(listed).read().split() if os.path.exists(f"{work}/lists/{d}.parquet")]
    with Pool(int(sys.argv[5]) if len(sys.argv) > 5 else 3) as p:
        r = list(p.imap_unordered(day, [(work, d, sorted(by.get(d, []), key=lambda q: q["t0"])) for d in days]))
    n = pd.DataFrame([x[0] for x in r])
    m = pd.DataFrame([z for x in r for z in x[1]])
    m.to_parquet(out)
    print(len(days), "days", json.dumps(n.drop(columns="day").sum().astype(int).to_dict()))
    q = m[~m.tor]
    print("events", q.event.nunique(), "on", q.day.nunique(), "days; possible twins", len(q), "; per event", q.groupby("event").size().describe()[["50%", "max"]].to_dict())
    print("with beam height within 200/300/400 m (at 0.5 degrees):", [int(q[abs(C_ - D_) <= x].event.nunique()) for x in (0.2, 0.3, 0.4) for C_, D_ in [(__import__("level2").height(q["range"], 0.5), __import__("level2").height(q.tor_range, 0.5))]])
