"""
ProbSevere's storms of one day (12 to 12 UTC): their tracks, places, what was known about each at each file, and the truth.

A storm is one of NOAA's outlines, followed by its number; it is at the middle of the outline. Everything a model sees at
a file comes from that file and earlier ones. The truth is version 1's (RULES.md there): a tornado within 10 km of the
storm's place at the same moment, from 5 minutes before to 30 minutes after.
"""
import datetime as dt
import os
import sys

import numpy as np
import orjson
import pyarrow.parquet as pq

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import truth  # noqa: E402
from score import AFTER, BEFORE, CALC_S, NEAR_KM  # noqa: E402
from truth import km, moved  # noqa: E402

UTC = dt.timezone.utc
GAP_S = 20 * 60  # the same number after a longer gap is another storm
LEAD_S, TAIL_S = 100 * 60, 45 * 60  # read outside the day: history before, places after


def begins(day):
    return dt.datetime.fromisoformat(day + "T12:00+00:00").timestamp()


def day_of(t):
    return str(dt.datetime.fromtimestamp(t - 12 * 3600, UTC).date())


def outlines(ring):
    """Per outline: middle, area (km²), length and width (km, from its second moments), direction of the long side (radians from east)."""
    flat = np.concatenate([np.asarray(r, float) for r in ring]).reshape(-1, 2) / 100
    n = np.array([len(r) // 2 for r in ring])
    at = np.r_[0, np.cumsum(n)[:-1]]
    who = np.repeat(np.arange(len(n)), n)
    x0, y0 = np.add.reduceat(flat[:, 0], at) / n, np.add.reduceat(flat[:, 1], at) / n
    c = np.cos(np.radians(y0))
    x, y = (flat[:, 0] - x0[who]) * 111.195 * c[who], (flat[:, 1] - y0[who]) * 111.195
    nxt = np.arange(len(x)) + 1
    nxt[at + n - 1] = at
    X, Y = x[nxt], y[nxt]
    a = x * Y - X * y
    s = lambda v: np.add.reduceat(v, at)
    A = s(a) / 2
    A = np.where(np.abs(A) < 1e-6, np.nan, A)
    cx, cy = s((x + X) * a) / (6 * A), s((y + Y) * a) / (6 * A)
    xx = s((x * x + x * X + X * X) * a) / (12 * A) - cx**2
    yy = s((y * y + y * Y + Y * Y) * a) / (12 * A) - cy**2
    xy = s((x * Y + 2 * x * y + 2 * X * Y + X * y) * a) / (24 * A) - cx * cy
    half, root = (xx + yy) / 2, np.sqrt(((xx - yy) / 2) ** 2 + xy**2)
    long, wide = 4 * np.sqrt(np.maximum(half + root, 0)), 4 * np.sqrt(np.maximum(half - root, 0))
    cx, cy = np.nan_to_num(cx), np.nan_to_num(cy)
    return y0 + cy / 111.195, x0 + cx / (111.195 * c), np.abs(np.nan_to_num(A)), np.nan_to_num(long), np.nan_to_num(wide), 0.5 * np.arctan2(2 * xy, xx - yy)


class Day:
    """All rows of a day's storms, sorted by storm and time. d: column → array; first/last: each storm's first and last row."""

    def __init__(self, folder, day, most_late=None):
        """most_late: files that came later than so many seconds after their time are left out, as nobody would still have read them."""
        self.day, b = day, begins(day)
        self.b = b
        parts, self.files, there = [], [], 0
        for k in (0, 1):
            t = pq.read_table(f"{folder}/{dt.date.fromisoformat(day) + dt.timedelta(days=k)}.parquet")
            files, t = orjson.loads(t.schema.metadata[b"files"]), t.to_pandas()
            there += sum(b <= f[0] < b + 86400 for f in files)
            if most_late is not None:
                files, t = [f for f in files if f[1] - f[0] <= most_late], t[t.up - t.t <= most_late]
            self.files += files
            parts.append(t)
        import pandas as pd

        d = pd.concat(parts, ignore_index=True)
        d = d[(d.t >= b - LEAD_S) & (d.t < b + 86400 + TAIL_S)]
        d = d.drop_duplicates(["id", "t"]).sort_values(["id", "t"], kind="stable").reset_index(drop=True)
        ring = d.pop("ring").to_list()
        self.ring = ring
        self.d = {c: d[c].to_numpy() for c in d}
        t, i = self.d["t"], self.d["id"]
        new = np.r_[True, (i[1:] != i[:-1]) | (np.diff(t) > GAP_S)] if len(t) else np.zeros(0, bool)
        self.first = np.flatnonzero(new)
        self.last = np.r_[self.first[1:], len(t)][: len(self.first)] - 1
        self.track = np.cumsum(new) - 1
        if len(t):
            self.d |= dict(zip(("lat", "lon", "area", "long", "wide", "turn"), outlines(ring)))
        self.there = there / 720

    def place(self, k, times):
        """Where storm k is at each time, as version 1 does it."""
        d, s = self.d, slice(self.first[k], self.last[k] + 1)
        t, la, lo = d["t"][s].astype(float), d["lat"][s], d["lon"][s]
        lat, lon = np.interp(times, t, la), np.interp(times, t, lo)
        for m, i in ((times < t[0], 0), (times > t[-1], -1)):
            if m.any():
                w = times[m] - t[i]
                lat[m], lon[m] = moved(la[i], lo[i], d["east"][s][i] / 1000 * w, -d["south"][s][i] / 1000 * w)
        return lat, lon

    def hits(self, tornadoes):
        """Storm → [(tornado, moments when it was within 10 km)]."""
        d, out = self.d, {}
        if not len(self.first):
            return out
        t0, t1 = d["t"][self.first], d["t"][self.last]
        for q in tornadoes:
            if q["t1"] < self.b - 7200 or q["t0"] > self.b + 86400 + 7200:
                continue
            x = np.unique(np.r_[np.arange(q["t0"], q["t1"] + 1, 60), [v for p in q["pieces"] for v in p[:2]]]).astype(float)
            a, o = truth.places(q, x)
            # Rough first: the storm's nearest end in time can't be farther than it could have moved.
            for k in np.flatnonzero((t0 <= q["t1"] + BEFORE + 600) & (t1 >= q["t0"] - AFTER - 600)):
                la, lo = d["lat"][self.first[k]], d["lon"][self.first[k]]
                lb, lq = d["lat"][self.last[k]], d["lon"][self.last[k]]
                if min(abs(la - q["lat"]), abs(lb - q["lat"])) > 6 or min(abs(lo - q["lon"]), abs(lq - q["lon"])) > 8:
                    continue
                y, z = self.place(k, x)
                near = km(y, z, a, o) <= NEAR_KM
                if near.any():
                    out.setdefault(int(k), []).append((q["id"], x[near]))
        return out

    def right(self, hits, when):
        """Per row: would a mark begun at `when` be right?"""
        out = np.zeros(len(when), bool)
        for k, h in hits.items():
            s = slice(self.first[k], self.last[k] + 1)
            for _, x in h:
                i = np.searchsorted(x, when[s] - BEFORE)
                out[s] |= (i < len(x)) & (x[np.minimum(i, len(x) - 1)] <= when[s] + AFTER)
        return out


def tornadoes(work, years=range(2020, 2026)):
    """All tornadoes of the years, kept ready in the work folder; "day" is their day from 12 to 12 UTC."""
    import pickle

    f = f"{work}/tornadoes-{min(years)}-{max(years)}.pkl"
    if not os.path.exists(f):
        tor = truth.tornadoes([f"{work}/events/{y}.csv.gz" for y in years])
        for q in tor:
            q["day"] = day_of(q["t0"])
        with open(f, "wb") as o:
            pickle.dump(tor, o)
    with open(f, "rb") as i:
        return pickle.load(i)


def ready(up):
    return up + CALC_S
