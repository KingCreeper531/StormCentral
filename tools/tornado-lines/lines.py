"""
What line of storms a place lies on, and where on it: from NOAA's radar picture of the country (MRMS) and hourly model (HRRR).

  python lines.py <places folder> <out folder> <list of days> [processes]

<places folder>: places-<year>.parquet of the branch tornado-tables. Only what was uploaded 30 s before a row's `time` is used.
The columns that say what came later (right, minutes_to_it, warning_*) are never read here. One parquet a day; `kind` says why a row has no numbers.
"""
import bisect
import datetime as dt
import glob
import os
import sys
from collections import OrderedDict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
from multiprocessing import get_context

import cv2
import eccodes as ec
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../tornado-early"))
import fields as F  # noqa: E402
import grids  # noqa: E402
import surroundings as A  # noqa: E402

READ = ["day", "row", "time", "track", "lat", "lon", "east", "north", "blend"]
CALC = 30
LEAST = 0.01
RAIN = 40  # dBZ: the body of a line
LONG, SLIM = 100, 5  # km; length squared over area (a strip 5 times as long as wide has 5, a round piece 1.3)
NEAR = 10  # km from the place to the piece
S = np.arange(-60, 61, 2.0)  # km along the line
BACK = 960  # seconds between the two pictures that give the speed
KY = 2.2239


def newest(files, times, t, known, slack=360):
    """The newest file valid at t or before that was there at `known`."""
    k = bisect.bisect_right(times, t) - 1
    while k >= 0 and times[k] > t - slack:
        if files[k][1] <= known:
            return k
        k -= 1
    return None


class Piece:
    """The strong rain near a place, in km east and north of it."""

    def __init__(self, ref, lat, lon, reach=220):
        i, j = (F.LAT0 - lat) / 0.02 - 0.5, (lon - F.LON0) / 0.02 - 0.5
        self.kx = KY * np.cos(np.radians(lat))
        a, b = int(reach / KY), int(reach / self.kx)
        self.i0, self.j0 = max(0, int(i) - a), max(0, int(j) - b)
        self.p = ref[self.i0 : int(i) + a, self.j0 : int(j) + b]
        self.y, self.x = i - self.i0, j - self.j0

    def body(self):
        k = cv2.morphologyEx((self.p >= RAIN * 2).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
        n, lab = cv2.connectedComponents(k, connectivity=8)
        yy, xx = np.nonzero(lab)
        e, m = (xx - self.x) * self.kx, (self.y - yy) * KY
        near = np.hypot(e, m) <= NEAR
        if not near.any():
            return None
        c = np.bincount(lab[yy[near], xx[near]], minlength=n)
        k = lab[yy, xx] == int(c.argmax())
        return np.c_[e[k], m[k]]

    def sample(self, e, m):
        """dBZ at points (km east, north)."""
        return cv2.remap(self.p.astype(np.float32) / 2, (self.x + e / self.kx).astype(np.float32), (self.y - m / KY).astype(np.float32), cv2.INTER_LINEAR, borderValue=0)


def edge(pts, n, reach=45):
    """The foremost strong rain for every step along the line, seen in the direction n (unit vector): km ahead of the place, NaN where there is none."""
    s, f = pts @ np.array([n[1], -n[0]]), pts @ n
    k = abs(f) <= reach
    q = np.full(len(S), np.nan)
    b = np.rint((s[k] - S[0]) / 2).astype(int)
    ok = (b >= 0) & (b < len(S))
    m = np.full(len(S), -np.inf)
    np.maximum.at(m, b[ok], f[k][ok])
    q[np.isfinite(m)] = m[np.isfinite(m)]
    return q


def med(f, a, b):
    k = (S >= a) & (S <= b) & np.isfinite(f)
    return np.median(f[k]) if k.sum() >= 4 else np.nan


def turned(f, n):
    """The normal of the front edge within 16 km of the place: a line through its points, outliers held down."""
    k = (abs(S) <= 16) & np.isfinite(f)
    if k.sum() < 8:
        return None
    x, y = S[k], f[k]
    i, j = np.triu_indices(len(x), 3)
    a = np.arctan(np.median((y[j] - y[i]) / (x[j] - x[i])))
    t = np.array([n[1], -n[0]])
    return np.cos(a) * n - np.sin(a) * t


def bulge(f):
    """How far the front edge at the place is ahead of the straight line between its neighbours, 20 to 45 km to both sides (km)."""
    l, r = med(f, -45, -20), med(f, 20, 45)
    return med(f, -8, 8) - (l + r) / 2


def shape(now, old, lat, lon, u, v, w):
    """Everything about the line but the wind. u, v: the place's motion (km/s); w: seconds between the two pictures."""
    P = Piece(now, lat, lon)
    b = P.body()
    if b is None:
        return {"kind": "no strong rain"}
    c = b - b.mean(0)
    val, vec = np.linalg.eigh(c.T @ c / len(c))
    long = np.ptp(c @ vec[:, 1])
    o = {"long": long, "slim": long**2 / (len(b) * KY * P.kx)}
    if long < LONG or o["slim"] < SLIM:
        return o | {"kind": "no line"}
    # The line's direction near the place, not that of the whole piece; its front is where it goes.
    q = b[np.hypot(*b.T) <= 50]
    q = q - q.mean(0)
    val, vec = np.linalg.eigh(q.T @ q / len(q))
    n = vec[:, 0]
    move = np.array([u, v]) * 1000
    if abs(n @ move) < 2:
        return o | {"kind": "front not clear"}
    n = n * np.sign(n @ move)
    whole = n
    f = edge(b, n)
    m = turned(f, n)
    if m is None:
        return o | {"kind": "front not clear"}
    if m @ move <= 0:
        return o | {"kind": "front not clear"}
    f = edge(b, whole)
    t = np.array([whole[1], -whole[0]])
    here = med(f, -8, 8)
    if not np.isfinite(here):
        return o | {"kind": "front not clear"}
    o |= {"kind": "line", "ne": m[0], "nn": m[1], "we": whole[0], "wn": whole[1], "front": here, "bulge": bulge(f)}
    # The end of the piece: along the line, from the place, to the farther-out side that is nearer.
    s = b @ t
    o["end"] = min(max(s.max(), 0), max(-s.min(), 0))
    # Rain behind the front edge: the piece 5 to 20 km behind it against the same strip 15 to 40 km to both sides.
    rows = np.arange(5, 21, 2.5)
    fill = np.interp(S, S[np.isfinite(f)], f[np.isfinite(f)])
    pts = whole[None, None] * (fill[:, None] - rows[None])[..., None] + t[None, None] * S[:, None, None]
    z = np.where(np.isfinite(f)[:, None], P.sample(pts[..., 0], pts[..., 1]), np.nan)
    mid, side = z[abs(S) <= 8], z[(abs(S) >= 15) & (abs(S) <= 40)]
    if np.isfinite(mid).sum() >= 20 and np.isfinite(side).sum() >= 40:
        o["behind"] = np.nanmean(mid) - np.nanmean(side)
    # The same front edge 16 minutes ago, in the same directions, at the place moved back.
    if old is not None:
        p = Piece(old, lat - v * w / 111.195, lon - u * w / 111.195 / np.cos(np.radians(lat)))
        b = p.body()
        if b is not None:
            g = edge(b, whole)
            o["faster"] = (bulge(f) - bulge(g)) * 1000 / w
            o["goes"] = whole @ move + (here - med(g, -8, 8)) * 1000 / w  # the front's own speed across the line, over the ground
    return o


WIND = {f"{c}{p}": (n, f"{p} mb") for c, n in (("u", "UGRD"), ("v", "VGRD"), ("h", "HGT")) for p in (850, 700, 500)}
WIND |= {"h0": ("HGT", "surface"), "u10": ("UGRD", "10 m"), "v10": ("VGRD", "10 m"), "us1": ("VUCSH", "0-1000"), "vs1": ("VVCSH", "0-1000")}


def wind(key):
    ix = [x.split(":") for x in grids.get(f"{A.BUCKET}/{key}.idx").text.strip().split("\n")]

    def one(name):
        n, level = WIND[name]
        i = next(i for i, r in enumerate(ix) if r[3] == n and r[4].startswith(level))
        end = str(int(ix[i + 1][1]) - 1) if i + 1 < len(ix) else ""
        for _ in range(3):
            r = grids.S.get(f"{A.BUCKET}/{key}", headers={"Range": f"bytes={ix[i][1]}-{end}"}, timeout=60)
            if r.status_code == 206 and r.content[-4:] == b"7777":
                h = ec.codes_new_from_message(r.content)
                x = ec.codes_get_values(h).astype(np.float32).reshape(A.NY, A.NX)
                ec.codes_release(h)
                return name, cv2.blur(x, (9, 9))  # the mean of about 27 km
        raise RuntimeError(f"{key} {name}")

    with ThreadPoolExecutor(6) as ex:
        return dict(ex.map(one, WIND))


def air(f, lat, lon):
    """Wind at 10 m and how it differs 1 and 3 km up (m/s, true east and north)."""
    x, y = A.where(lat, lon)
    i, j = np.clip(np.rint(y).astype(int), 0, A.NY - 1), np.clip(np.rint(x).astype(int), 0, A.NX - 1)
    g = {k: v[i, j].astype(float) for k, v in f.items()}
    # HRRR's winds point along its grid; turned to true east and north.
    a = np.radians(lon + 97.5) * np.sin(np.radians(38.5))
    out, top = {}, {}
    for c in "uv":
        h = np.stack([np.full(len(lat), 10.0)] + [g[f"h{p}"] - g["h0"] for p in (850, 700, 500)])
        w = np.stack([g[f"{c}10"]] + [g[f"{c}{p}"] for p in (850, 700, 500)])
        top[c] = np.array([np.interp(3000, h[h[:, q] >= 10, q], w[h[:, q] >= 10, q]) for q in range(len(lat))])  # levels under the ground don't count
    turn = lambda u, v: (u * np.cos(a) + v * np.sin(a), v * np.cos(a) - u * np.sin(a))
    out["u10"], out["v10"] = turn(g["u10"], g["v10"])
    out["us1"], out["vs1"] = turn(g["us1"], g["vs1"])
    out["us3"], out["vs3"] = turn(top["u"] - g["u10"], top["v"] - g["v10"])
    return out


def day(places, d):
    q = pd.concat([pd.read_parquet(f, columns=READ, filters=[("day", "==", d)]) for f in glob.glob(f"{places}/places-{d[:4]}.parquet")])
    q = q[q.blend >= LEAST].sort_values("time", kind="stable").reset_index(drop=True)
    if not len(q):
        return q
    b = dt.date.fromisoformat(d)
    files = sorted(x for k in (0, 1) for x in grids.listing(f"CONUS/{F.FIELDS['ref']}/{b + dt.timedelta(days=k):%Y%m%d}/"))
    times = [x[0] for x in files]
    kept, ahead, ex = OrderedDict(), {}, ThreadPoolExecutor(3)

    def load(k):
        try:
            return F.coarse(grids.get(f"{grids.BUCKET}/{files[k][2]}").content, "ref")
        except Exception:
            return None

    def grid(k):
        if k not in kept:
            kept[k] = ahead.pop(k).result() if k in ahead else load(k)
            while len(kept) > 14:
                kept.popitem(last=False)
        return kept[k]

    out = [None] * len(q)
    steps = list(q.groupby("time"))
    now_of = [newest(files, times, t, t - CALC, 900) for t, _ in steps]
    for s, (t, g) in enumerate(steps):
        k = now_of[s]
        for a in now_of[s + 1 : s + 4]:
            if a is not None and a not in kept and a not in ahead:
                ahead[a] = ex.submit(load, a)
        if k is None:
            for i in g.index:
                out[i] = {"kind": "no picture"}
            continue
        m = newest(files, times, times[k] - BACK, t - CALC)
        now, old = grid(k), grid(m) if m is not None else None
        for x in g.itertuples():
            if now is None:
                out[x.Index] = {"kind": "no picture"}
                continue
            u, v, w = x.east / 1000, x.north / 1000, t - times[k]
            la, lo = x.lat - v * w / 111.195, x.lon - u * w / 111.195 / np.cos(np.radians(x.lat))
            out[x.Index] = shape(now, old, la, lo, u, v, times[k] - times[m] if m is not None else 1) | {"picture_age": w}
    q = pd.concat([q, pd.DataFrame(out)], axis=1)
    on = q[q.kind == "line"]
    if len(on):
        runs = A.run_files(d)
        which = np.array([bisect.bisect_right([x[0] for x in runs], s - CALC) - 1 for s in on.time], int)
        parts = []
        for k in np.unique(which):
            g = on[which == k]
            if k < 0 or g.time.min() - runs[k][1] > 4 * 3600:
                continue
            # The air the line runs into: 40 km ahead of the front edge.
            r = g.front.to_numpy() + 40
            la, lo = g.lat + r * g.wn / 111.195, g.lon + r * g.we / 111.195 / np.cos(np.radians(g.lat))
            parts.append(pd.DataFrame(air(wind(runs[k][2]), la.to_numpy(), lo.to_numpy()), index=g.index))
        if parts:
            q = q.join(pd.concat(parts))
    return q


def one(a):
    places, folder, d = a
    o = f"{folder}/{d}.parquet"
    if os.path.exists(o):
        return d, "there"
    try:
        q = day(places, d)
        q.to_parquet(o + ".part", compression="zstd")
        os.rename(o + ".part", o)
        return d, len(q), int((q.kind == "line").sum()) if len(q) else 0
    except Exception as e:
        return d, f"{type(e).__name__}: {e}"[:200]


if __name__ == "__main__":
    places, folder, listed = sys.argv[1:4]
    os.makedirs(folder, exist_ok=True)
    never = set(open(os.path.join(HERE, "../tornado-early/closed-days.txt")).read().split())
    days = [d for d in open(listed).read().split() if not os.path.exists(f"{folder}/{d}.parquet")]
    assert not never & set(days)
    with ProcessPoolExecutor(int(sys.argv[4]) if len(sys.argv) > 4 else 4, mp_context=get_context("spawn"), max_tasks_per_child=8) as p:
        for k, f in enumerate(as_completed([p.submit(one, (places, folder, d)) for d in days])):
            print(k + 1, "/", len(days), *f.result(), flush=True)
