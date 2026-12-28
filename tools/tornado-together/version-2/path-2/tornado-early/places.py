"""
Links the places of fields.py over time and adds the truth → one table a day, in the shape tornado-look/v2's scripts read.

  python places.py <fields folder> <table folder> <work> <list of days>

Truth and counting are the shared ones: a tornado within 10 km of the place at the same moment, 5 minutes before to 30
minutes after a mark. A place moves along its links, and with its own motion before the first and after the last.
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "../tornado-look/v2"), os.path.join(HERE, "../tornado-look")]
import objects as O  # noqa: E402
import truth  # noqa: E402
from truth import km, moved  # noqa: E402

LINK_KM, LINK_S = 8, 12 * 60


def link(t, lat, lon, u, v):
    """The number of the track each place belongs to: nearest first, a track's last place moved on to now."""
    track, last, n = np.full(len(t), -1), {}, 0
    for now in np.unique(t):
        idx = np.flatnonzero(t == now)
        last = {s: i for s, i in last.items() if now - t[i] <= LINK_S}
        if last:
            s, i = np.array(list(last)), np.array(list(last.values()))
            w = now - t[i]
            la, lo = moved(lat[i], lon[i], u[i] * w, v[i] * w)
            d = km(la[:, None], lo[:, None], lat[idx][None], lon[idx][None])
            a, b = np.nonzero(d <= LINK_KM)
            used = set()
            for k in np.argsort(d[a, b], kind="stable"):
                x, j = s[a[k]], idx[b[k]]
                if x not in used and track[j] < 0:
                    track[j] = x
                    used.add(x)
        for j in idx:
            if track[j] < 0:
                track[j] = n
                n += 1
            last[track[j]] = j
    return track


class Places(O.Day):
    """The shared class for a day's storms, filled with places instead of outlines."""

    def __init__(self, day, q):
        self.day, self.b = day, O.begins(day)
        q = q.sort_values("t", kind="stable").reset_index(drop=True)
        u, v = q.u.fillna(0).to_numpy(float), q.v.fillna(0).to_numpy(float)
        q = q.copy()
        q["track"] = link(q.t.to_numpy(), q.lat.to_numpy(), q.lon.to_numpy(), u, v) if len(q) else []
        q = q.sort_values(["track", "t"], kind="stable").reset_index(drop=True)
        self.q = q
        self.d = {"t": q.t.to_numpy(), "lat": q.lat.to_numpy(), "lon": q.lon.to_numpy(), "east": q.u.fillna(0).to_numpy(float) * 1000, "south": -q.v.fillna(0).to_numpy(float) * 1000}
        k = q.track.to_numpy()
        new = np.r_[True, k[1:] != k[:-1]] if len(q) else np.zeros(0, bool)
        self.first = np.flatnonzero(new)
        self.last = np.r_[self.first[1:], len(q)][: len(self.first)] - 1
        self.track = np.cumsum(new) - 1


def right(tornadoes, when, lat, lon, east, north):
    """
    Per row: would a mark begun now be right? As the common judge has it: the mark moves on with the motion of this moment.
    And how many minutes the first of those tornadoes begins after it (NaN without one).
    """
    out, lead = np.zeros(len(when), bool), np.full(len(when), np.nan)
    for q in tornadoes:
        x = np.unique(np.r_[np.arange(q["t0"], q["t1"] + 1, 60), [v for p in q["pieces"] for v in p[:2]]]).astype(float)
        a, o = truth.places(q, x)
        near = np.zeros(len(when), bool)
        for s, la, lo in zip(x, a, o):
            i = np.flatnonzero((when >= s - O.AFTER) & (when <= s + O.BEFORE) & (abs(lat - la) < 1.7) & ~near)
            if len(i) and la == la:
                w = s - when[i]
                y = (la - lat[i]) * 111.195 - north[i] * w / 1000
                z = (lo - lon[i]) * 111.195 * np.cos(np.radians(lat[i])) - east[i] * w / 1000
                near[i] |= y * y + z * z <= O.NEAR_KM**2
        out |= near
        lead[near] = np.fmin(lead[near], (q["t0"] - when[near]) / 60)
    return out, lead


def past(D):
    """What a track's own earlier places add."""
    q, k, t = D.q, D.track, D.d["t"]
    b = D.first[k]
    out = {"age": (t - t[b]) / 60, "steps": np.arange(len(q)) - b}
    for c in ("ll_top", "ml_top", "lls_max3", "ll_sum"):
        v = q[c].to_numpy(float)
        g = pd.Series(v).groupby(k)
        out[c + "_best"] = g.cummax().to_numpy()
        for n in (1, 2, 4):
            i = np.arange(len(q)) - n
            ok = (i >= b) & (t - t[np.maximum(i, 0)] <= n * 240 + 240)
            out[f"{c}_d{n}"] = np.where(ok, v - v[np.maximum(i, 0)], np.nan)
    return out


def one(a):
    fields, folder, work, day = a
    o = f"{folder}/{day}.parquet"
    if os.path.exists(o):
        return day, -1, 0
    q = pd.read_parquet(f"{fields}/{day}.parquet")
    there = q.t[(q.t >= O.begins(day)) & (q.t < O.begins(day) + 86400)].nunique() / 360
    missing = q.attrs.get("missing", 0)
    D = Places(day, q)
    near = [x for x in (O.tornadoes(work) if work else []) if abs(x["t0"] - D.b - 43200) < 43200 + 7200]
    q = D.q
    # A mark is seen after the last file's upload and the calculation; by then the place has moved on.
    seen = q.ready.to_numpy(float) + O.CALC_S
    w = seen - q.valid.to_numpy(float)
    la, lo = moved(D.d["lat"], D.d["lon"], D.d["east"] / 1000 * w, -D.d["south"] / 1000 * w)
    c = {n: q[n].to_numpy(np.float32) for n in q if n not in ("t", "ready", "valid", "track", "lat", "lon", "row")}
    c |= {n: np.asarray(v, np.float32) for n, v in past(D).items()}
    c |= {"lat": q.lat.to_numpy(np.float32), "hour": ((q.t / 3600 + q.lon / 15) % 24).to_numpy(np.float32), "season": np.float32(pd.to_datetime(q.t, unit="s").dt.dayofyear)}
    c |= {"_row": q.row.to_numpy(np.int64), "_track": D.track.astype(np.int64), "_t": q.t.to_numpy(np.int64), "_seen": seen, "_lat": la, "_lon": lo, "_east": D.d["east"], "_north": -D.d["south"]}
    c |= dict(zip(("_y", "_lead"), right(near, seen, la, lo, c["_east"], c["_north"])))
    # When files come late and together, only the newest scan counts: nobody would still mark from the older ones.
    steps, k = np.unique(q.t.to_numpy(), return_index=True)
    known = q.ready.to_numpy(float)[k]
    old = steps[:-1][np.minimum.accumulate(known[::-1])[::-1][1:] <= known[:-1]] if len(steps) else steps
    now = ~np.isin(c["_t"], old)
    c = {n: np.broadcast_to(v, len(q))[now] for n, v in c.items()}
    t = pa.table(c).replace_schema_metadata({b"there": str(1 - missing / 381).encode(), b"seen": str(there).encode()})
    pq.write_table(t, o + ".part", compression="zstd")
    os.rename(o + ".part", o)
    return day, int(now.sum()), int(c["_y"].sum())


if __name__ == "__main__":
    fields, folder, work, listed = sys.argv[1:5]
    os.makedirs(folder, exist_ok=True)
    if work:  # "": no truth at all, every place counts as not right
        O.tornadoes(work)
    days = [d for d in open(listed).read().split() if os.path.exists(f"{fields}/{d}.parquet")]
    with Pool(int(os.environ.get("PROCESSES", 4))) as p:
        for r in p.imap_unordered(one, [(fields, folder, work, d) for d in days], chunksize=4):
            if r[1] >= 0:
                print(*r, flush=True)
