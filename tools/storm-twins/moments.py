"""
Step 1a. Rotating storms of a day and the moments at which a pair could be formed. Outcome: a first tornado 15 to 45
minutes after the moment, or never one.

  python moments.py <work> <list of days> <tornadoes.pkl> <out.parquet> [processes]

A storm is a chain of cells with rotation rank 3 or more (or a TVS) in the storm lists of the nearest radar, linked by
movement (chains.py and storms.py of ../tornado-look). A moment is the time of one of its cells.
"""
import pickle
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import chains as C
import storms
from truth import km, moved, places

EARLY, LATE = 45 * 60, 15 * 60
NEAR = 10  # km: the storm's tornado
CLEAR = 25  # km: a storm without a tornado had none this near, ever
MAX_RANGE = 130


def path(tor):
    rows = []
    for k, q in enumerate(tor):
        t = np.unique(np.r_[np.arange(q["t0"], q["t1"] + 1, 60), q["t0"], q["t1"]]).astype(float)
        la, lo = places(q, t)
        ok = np.isfinite(la)
        rows.append(np.c_[t[ok], la[ok], lo[ok], np.full(ok.sum(), k)])
    return np.concatenate(rows) if rows else np.zeros((0, 4))


def at(g, times):
    """Where the chain is at each time; outside its life moved on with its own motion (median of its last or first cells)."""
    t, la, lo, u, v = (g[c].to_numpy(float) for c in ("t", "lat", "lon", "u", "v"))
    times = np.asarray(times, float)
    y, x = np.interp(times, t, la), np.interp(times, t, lo)
    for m, i, w in ((times < t[0], 0, slice(0, 4)), (times > t[-1], -1, slice(-4, None))):
        if m.any():
            d = times[m] - t[i]
            y[m], x[m] = moved(la[i], lo[i], np.median(u[w]) * d, np.median(v[w]) * d)
    return y, x


def day(a):
    work, d, tor = a
    b = pd.Timestamp(d + "T12:00Z").timestamp()
    cells = pd.read_parquet(f"{work}/lists/{d}.parquet")
    e = C.eligible(cells)
    if not len(e):
        return None
    e = storms.link(e)
    e = e[(e.t >= b) & (e.t < b + 86400)]
    p = path(tor)
    begins = {k: (q["t0"], *[z[0] for z in places(q, np.array([q["t0"]]))]) for k, q in enumerate(tor)}
    out = []
    for s, g in e.groupby("storm"):
        g = g.sort_values("t")
        t = g.t.to_numpy(float)
        # Every moment of every tornado against the storm's place then, two hours beyond its life on both sides.
        near = np.full(len(p), 1e9)
        w = (p[:, 0] > t[0] - 7200) & (p[:, 0] < t[-1] + 7200)
        if w.any():
            y, x = at(g, p[w, 0])
            near[w] = km(y, x, p[w, 1], p[w, 2])
        any_near = near.min() if len(near) else 1e9
        first = None
        if any_near <= CLEAR:
            # Its first tornado: the earliest that began within 10 km of it, while the storm was listed or at most 45 minutes after.
            c = []
            for k, (t0, la, lo) in begins.items():
                if t[0] - 600 <= t0 <= t[-1] + EARLY:
                    y, x = at(g, [t0])
                    q = float(km(y[0], x[0], la, lo))
                    if q <= NEAR:
                        c.append((t0, q, k))
            if not c:
                continue
            first = min(c)
            # Any other tornado within 25 km before: not a first one.
            if ((near <= CLEAR) & (p[:, 0] < first[0]) & (p[:, 3] != first[2])).any():
                continue
        for i in range(len(g)):
            r = g.iloc[i]
            if r.RANGE > MAX_RANGE or not np.isfinite(r.RANGE):
                continue
            lead = np.nan
            if first is not None:
                lead = (first[0] - r.t) / 60
                if not LATE <= first[0] - r.t <= EARLY:
                    continue
            back = g[(g.t <= r.t) & (g.t > r.t - 1800)]
            out.append(dict(day=d, storm=int(s), t=int(r.t), lat=r.lat, lon=r.lon, u=r.u * 1000, v=r.v * 1000, radar=r.radar, range=float(r.RANGE), rank=int(r["rank"]), tvs=bool(r.tvs), rank30=int(back["rank"].max()), seen30=len(back), age=(r.t - t[0]) / 60, lasts=(t[-1] - r.t) / 60, vil=r.VIL, top=r.TOP, dbz=r.MAX_DBZ, tor=first is not None, lead=lead, tor_id=tor[first[2]]["id"] if first else "", ef=tor[first[2]]["ef"] if first else -9, tor_km=first[1] if first else np.nan, nearest_tor=min(any_near, 999)))
    return pd.DataFrame(out)


if __name__ == "__main__":
    import os

    work, listed, tors, out = sys.argv[1:5]
    tor = pickle.load(open(tors, "rb"))
    by = {}
    for q in tor:
        by.setdefault(q["day"], []).append(q)
    days = [d for d in open(listed).read().split() if os.path.exists(f"{work}/lists/{d}.parquet")]
    with Pool(int(sys.argv[5]) if len(sys.argv) > 5 else 3) as p:
        r = [x for x in p.imap_unordered(day, [(work, d, by.get(d, [])) for d in days]) if x is not None and len(x)]
    m = pd.concat(r, ignore_index=True)
    m.to_parquet(out)
    t = m[m.tor]
    print(len(days), "days;", len(m), "moments; storms with a first tornado", t.groupby(["day", "storm"]).ngroups, "on", t.day.nunique(), "days, without", m[~m.tor].groupby(["day", "storm"]).ngroups)
