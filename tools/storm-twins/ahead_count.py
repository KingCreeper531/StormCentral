"""
AHEAD.md, first gate: how many tornado storms have a partner, from storm lists and tornado records only. Nothing about the air.

  python ahead_count.py <work> <list of days> <tornadoes of the closed part> [processes]      (PYTHONPATH: ../tornado-look of tornado-ai-2, chains.py)
"""
import collections, glob, json, os, sys
from multiprocessing import Pool
import numpy as np, pandas as pd
import storms, truth
from tornadoes import day_of
from truth import km, moved, places

BACK, LEAD, LATER = 1200, 1200, 1800
SL = np.array([storms.RADARS[s] for s in sorted(storms.RADARS)], float)
near_radar = lambda la, lo: bool((((d := km(SL[:, 0], SL[:, 1], la, lo)) >= 25) & (d <= 120)).any())


def scan(c, t, back=420):
    """The newest list of each radar in the 7 minutes up to t."""
    q = c[(c.t <= t) & (c.t > t - back)]
    return q[q.t == q.groupby("NEXRAD").t.transform("max")]


def found(c, t, la, lo, reach=10):
    q = c[(c.t >= t - 420) & (c.t <= t + 420)]
    return bool(len(q) and (km(la, lo, q.LAT.to_numpy(float), q.LON.to_numpy(float)) <= reach).any())


def storm(c, t, r):
    """A cell of the list as a storm at t: known 20 minutes back on its own way, moving; or None."""
    w = r.SKNT * 0.000514444
    if not w * 1000 >= 5: return None
    u, v = -w * np.sin(np.radians(r.DRCT)), -w * np.cos(np.radians(r.DRCT))
    la, lo = moved(r.LAT, r.LON, u * (t - r.t), v * (t - r.t))
    if not near_radar(la, lo): return None
    if not found(c, t - BACK, *moved(la, lo, -u * BACK, -v * BACK)): return None
    return dict(lat=float(la), lon=float(lo), u=u, v=v)


def turning(rot, t, s):
    """Rank 3 or more, or a TVS, within 10 km of its way in the 30 minutes before t."""
    q = rot[(rot.t <= t) & (rot.t > t - 1800)]
    if not len(q): return False
    d = q.t.to_numpy(float) - t
    la, lo = moved(s["lat"], s["lon"], s["u"] * d, s["v"] * d)
    return bool((km(la, lo, q.LAT.to_numpy(float), q.LON.to_numpy(float)) <= 10).any())


def clean(p, t, s, a, b):
    """No tornado within 25 km of its way between the two times."""
    w = (p[:, 0] >= a) & (p[:, 0] <= b)
    if not w.any(): return True
    la, lo = moved(s["lat"], s["lon"], s["u"] * (p[w, 0] - t), s["v"] * (p[w, 0] - t))
    return not (km(la, lo, p[w, 1], p[w, 2]) <= 25).any()


def path(tor):
    r = []
    for q in tor:
        t = np.unique(np.r_[np.arange(q["t0"], q["t1"] + 1, 60), q["t0"], q["t1"]]).astype(float); la, lo = places(q, t); ok = np.isfinite(la); r.append(np.c_[t, la, lo][ok])
    return np.concatenate(r) if r else np.zeros((0, 3))


def day(a):
    work, d, tor, p = a
    n = collections.Counter(tornadoes=len(tor)); rows = []
    c = pd.read_parquet(f"{work}/lists/{d}.parquet"); c = c[c.MAX_DBZ >= 40]; c = c[c.NEXRAD.isin(storms.RADARS)]; rot = c[(c["rank"] >= 3) | c.tvs]
    # A cell too new to have a motion of its own gets the middle one of its list, as in chains.py.
    c = c.assign(own=c.SKNT > 0); m = c[c.own].groupby(["NEXRAD", "t"])[["DRCT", "SKNT"]].median().reindex(pd.MultiIndex.from_arrays([c.NEXRAD, c.t])).to_numpy(float)
    c["DRCT"], c["SKNT"] = np.where(c.own, c.DRCT, m[:, 0]), np.where(c.own, c.SKNT, m[:, 1])
    for q in tor:
        T = float(q["t0"]); t = T - LEAD; la, lo = (float(z[0]) for z in places(q, np.array([T]))); best = None
        for r in scan(c, t).itertuples():
            s = storm(c, t, r)
            if s is None: continue
            f = float(km(*moved(s["lat"], s["lon"], s["u"] * LEAD, s["v"] * LEAD), la, lo))
            if f <= 10 and (best is None or f < best[0]): best = (f, s)
        if best is None: n["no storm on the lists, 20 minutes back"] += 1; continue
        s = best[1]
        if not clean(p, t, s, T - 7200, T - 1): n["a tornado before"] += 1; continue
        n["1. tornado storms"] += 1; spin = turning(rot, t, s); n["with rotation"] += spin
        any_, both, seen = 0, 0, []
        for r in scan(c, t).itertuples():
            g = float(km(s["lat"], s["lon"], r.LAT, r.LON))
            if not 35 <= g <= 405: continue
            if seen and (km(np.array(seen)[:, 0], np.array(seen)[:, 1], r.LAT, r.LON) <= 15).any(): continue
            z = storm(c, t, r)
            if z is None or not 40 <= km(s["lat"], s["lon"], z["lat"], z["lon"]) <= 400: continue
            if not found(c, t + LATER, *moved(z["lat"], z["lon"], z["u"] * LATER, z["v"] * LATER)) or not clean(p, t, z, t - 3600, t + 3600): continue
            seen.append((r.LAT, r.LON)); any_ += 1; both += spin and turning(rot, t, z)
            if both >= 3 or (not spin and any_): break
        n["2. with a partner"] += any_ > 0; n["3. both rotate"] += both > 0
        rows.append(dict(day=d, any=any_ > 0, both=both > 0))
    return n, rows


if __name__ == "__main__":
    work, listed, closed = sys.argv[1], sys.argv[2], int(sys.argv[3]); days = sorted(open(listed).read().split())
    tor = [q | dict(day=day_of(q["t0"])) for q in truth.tornadoes([f"{work}/events/{y}.csv.gz" for y in sorted({d[:4] for d in days})])]
    tor = [q for q in tor if q["day"] in set(days)]; by = collections.defaultdict(list); [by[q["day"]].append(q) for q in tor]
    have = [d for d in days if os.path.exists(f"{work}/lists/{d}.parquet")]
    print(len(days), "days,", len(by), "with tornadoes,", len(tor), "tornadoes; lists of", len(have), "days with", sum(len(by[d]) for d in have), "tornadoes")
    with Pool(int(sys.argv[4]) if len(sys.argv) > 4 else 2) as pool:
        r = list(pool.imap_unordered(day, [(work, d, by[d], path(by[d])) for d in have if by[d]]))
    n = sum((x[0] for x in r), collections.Counter()); m = pd.DataFrame([z for x in r for z in x[1]])
    for k in ("tornadoes", "no storm on the lists, 20 minutes back", "a tornado before", "1. tornado storms", "with rotation", "2. with a partner", "3. both rotate"): print(f"{k:42s}{n[k]:6d}")
    for k, c in (("2. with a partner", "any"), ("3. both rotate", "both")):
        g = m[m[c]].groupby("day").size(); x = n[k] / n["tornadoes"] * closed
        print(f"{k}: {len(g)} days, at most on one day {g.max()}; on {closed} tornadoes about {x:.0f} (292 needed)")
