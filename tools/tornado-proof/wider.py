"""
Marks in a line of storms as a stretch of that line instead of a point (WIDER.md).

  python wider.py <work> <days.txt> <said.parquet> <folder for what the pictures said> [processes] [--listed]

<work> and <said> as for judge.py; --listed: the places are the storm list's and are moved with at_tornado first.
"""
import bisect
import datetime as dt
import functools
import gzip
import io
import json
import math
import os
import re
import struct
import sys
import time
from multiprocessing import get_context

import numpy as np
import pandas as pd
import requests

import judge as J
import prepare

BUCKET = "https://noaa-mrms-pds.s3.amazonaws.com"
PRODUCT = "CONUS/MergedReflectivityQCComposite_00.50"
UTC = dt.timezone.utc
CALC, OLD, USUAL_DELAY = 30, 600, 120
LAT0, LON0, CELL = 55.0, -130.0, 0.02  # the picture's corner, and two of its cells
DBZ, LONG, TIMES, LOCAL = 35, 100, 3, 50
HALF, NEAR = 25.0, float(J.NEAR_KM)
AREA = math.pi * NEAR**2 + 4 * HALF * NEAR
KINDS = ("point", "along", "across", "circle")
LEVELS, DRAWS, GOAL, MOST = 80, 10000, 2.7, 13
S = requests.Session()


def get(url, **kw):
    for k in range(6):
        try:
            r = S.get(url, timeout=60, **kw)
            if r.status_code == 200:
                return r
            if r.status_code in (403, 404):
                return None
        except requests.RequestException:
            pass
        time.sleep(2**k)
    raise RuntimeError(url)


def listing(day):
    """[(could be read, valid, key)] of the pictures of a 12 to 12 UTC day, in the order they came."""
    out = []
    for k in (0, 1):
        token = None
        while True:
            q = {"list-type": 2, "prefix": f"{PRODUCT}/{dt.date.fromisoformat(day) + dt.timedelta(days=k):%Y%m%d}/", **({"continuation-token": token} if token else {})}
            x = get(BUCKET + "/", params=q).text
            for key, up in re.findall(r"<Key>([^<]*)</Key><LastModified>([^<]*)", x):
                m = re.search(r"_(\d{8}-\d{6})\.grib2", key)
                if m:
                    t = dt.datetime.strptime(m[1], "%Y%m%d-%H%M%S").replace(tzinfo=UTC).timestamp()
                    up = dt.datetime.fromisoformat(up.replace("Z", "+00:00")).timestamp()
                    out.append((up if t < up < t + 86400 else t + USUAL_DELAY, t, key))
            m = re.search("<NextContinuationToken>([^<]*)", x)
            if not m:
                break
            token = m[1]
    return sorted(out)


def rain(raw):
    """Where the picture has 35 dBZ and more, on cells of 0.02°."""
    from PIL import Image

    Image.MAX_IMAGE_PIXELS = None
    b, at, how = gzip.decompress(raw), 16, None
    while b[at : at + 4] != b"7777":
        n, kind = struct.unpack(">IB", b[at : at + 5])
        if kind == 5:
            if struct.unpack(">H", b[at + 9 : at + 11])[0] != 41:
                raise ValueError("not packed as PNG")
            base = struct.unpack(">f", b[at + 11 : at + 15])[0]
            e, d = ((-1 if x & 0x8000 else 1) * (x & 0x7FFF) for x in struct.unpack(">HH", b[at + 15 : at + 19]))
            how = base, e, d
        if kind == 7:
            v = np.asarray(Image.open(io.BytesIO(b[at + 5 : at + n])))
        at += n
    if v.shape != (3500, 7000):
        raise ValueError(f"shape {v.shape}")
    base, e, d = how
    v = v >= math.ceil((DBZ * 10.0**d - base) / 2.0**e)
    return v[::2, ::2] | v[1::2, ::2] | v[::2, 1::2] | v[1::2, 1::2]


def box(x, y):
    """Length and width of the smallest box around points, turned any way."""
    from scipy.spatial import ConvexHull, QhullError

    p = np.c_[x, y]
    try:
        h = p[ConvexHull(p).vertices]
    except QhullError:
        return float(np.hypot(np.ptp(x), np.ptp(y))), 0.0
    e = np.diff(np.r_[h, h[:1]], axis=0)
    e /= np.hypot(*e.T)[:, None]
    a, b = np.ptp(h @ e.T, axis=0), np.ptp(h @ np.stack([-e[:, 1], e[:, 0]]), axis=0)
    k = np.argmin(a * b)
    return float(max(a[k], b[k])), float(min(a[k], b[k]))


def piece(wet, lat, lon):
    """The piece of rain at a place: length, width (km), and its direction nearby (east, north)."""
    from scipy import ndimage

    ky = CELL * J.KM
    i, j = int(round((LAT0 - lat) / CELL - 0.5)), int(round((lon - LON0) / CELL - 0.5))
    if not (0 <= i < wet.shape[0] and 0 <= j < wet.shape[1]):
        return 0.0, 0.0, 0.0, 0.0
    a, b = max(0, i - 250), max(0, j - 320)
    p = np.pad(wet[a : i + 250, b : j + 320], 1)
    k = ndimage.binary_closing(p, np.ones((3, 3)))[1:-1, 1:-1]
    lab, n = ndimage.label(k, np.ones((3, 3)))
    y, x = i - a, j - b
    near = lab[max(0, y - 3) : y + 4, max(0, x - 4) : x + 5]
    c = np.bincount(near[near > 0], minlength=n + 1)
    if not c.any():
        return 0.0, 0.0, 0.0, 0.0
    yy, xx = np.nonzero(lab == int(c.argmax()))
    e, n = (xx - x) * ky * math.cos(math.radians(lat)), (y - yy) * ky
    long, wide = box(e, n)
    o = np.hypot(e, n) <= LOCAL
    if o.sum() < 3:
        return long, wide, 0.0, 0.0
    w, v = np.linalg.eigh(np.cov(e[o], n[o]))
    return long, wide, float(v[0, 1]), float(v[1, 1])


class Lines:
    """For a place and a time: does a line of storms lie there, and which way does it run? Asked only where a mark begins."""

    def __init__(self, day, folder):
        self.file, self.day = f"{folder}/{day}.json", day
        self.known = json.load(open(self.file)) if os.path.exists(self.file) else {}
        self.new = False

    @functools.cached_property
    def files(self):
        return listing(self.day)

    @functools.lru_cache(maxsize=720)
    def picture(self, key):
        r = get(f"{BUCKET}/{key}")
        try:
            return np.packbits(rain(r.content), axis=1) if r else None
        except (ValueError, OSError, struct.error):
            return None

    def __call__(self, t, lat, lon):
        name = f"{t:.0f} {lat:.4f} {lon:.4f}"
        if name not in self.known:
            k = bisect.bisect_right(self.files, (t - CALC, 1e18)) - 1
            # The newest by its own time among those that had come.
            k = max(range(max(0, k - 20), k + 1), key=lambda x: self.files[x][1], default=-1)
            p = self.picture(self.files[k][2]) if k >= 0 and self.files[k][1] >= t - OLD else None
            self.known[name], self.new = None if p is None else piece(np.unpackbits(p, axis=1).view(bool), lat, lon), True
        x = self.known[name]
        if not x or x[0] < LONG or x[0] < TIMES * x[1] or not (x[2] or x[3]):
            return None
        return x[2], x[3]

    def save(self):
        if self.new:
            json.dump(self.known, open(self.file + ".part", "w"))
            os.rename(self.file + ".part", self.file)


def form(kind, way):
    """Half the stretch (km east, north) and what counts as near: (0, 0, 10) is the judge's own mark."""
    if kind == "point" or way is None:
        return 0.0, 0.0, NEAR
    if kind == "circle":
        return 0.0, 0.0, math.sqrt(AREA / math.pi)
    e, n = way if kind == "along" else (-way[1], way[0])
    return HALF * e, HALF * n, NEAR


def off(x, y, f):
    """Km from places (x, y), seen from the mark's middle, to its stretch."""
    e, n, _ = f
    s = e * e + n * n
    k = np.clip((x * e + y * n) / s, -1, 1) if s else 0.0
    return np.hypot(x - k * e, y - k * n)


def marks(q, threshold, kind, line):
    """judge.marks for marks of any form: [(row, form)]."""
    t, lat, lon, east, north, score, name = q
    out, on, covered = [], [], {}
    for i in np.flatnonzero(score >= threshold).tolist():
        now, n = t[i], name[i]
        if n and covered.get(n, -1e18) >= now:
            continue
        on = [x for x in on if t[x[0]] + J.HOLDS >= now]
        c, end = math.cos(math.radians(lat[i])), None
        for j, f in on:
            d = now - t[j]
            y = (lat[i] - lat[j]) * J.KM - north[j] * d / 1000
            x = (lon[i] - lon[j]) * J.KM * c - east[j] * d / 1000
            if off(x, y, f) <= f[2]:
                end = t[j] + J.HOLDS
                break
        if end is None:
            f = form(kind, None if kind == "point" else line(t[i], lat[i], lon[i]))
            out.append((i, f))
            on.append((i, f))
            end = now + J.HOLDS
        if n:
            covered[n] = end
    return out


def right(q, i, f, points):
    """judge.right for a mark of any form."""
    t, lat, lon, east, north = (x[i] for x in q[:5])
    pt, pla, plo, pid = points
    a, b = np.searchsorted(pt, t - J.BEFORE), np.searchsorted(pt, t + J.AFTER, side="right")
    d = pt[a:b] - t
    y = (pla[a:b] - lat) * J.KM - north * d / 1000
    x = (plo[a:b] - lon) * J.KM * math.cos(math.radians(lat)) - east * d / 1000
    return sorted(set(pid[a:b][off(x, y, f) <= f[2]].tolist()))


def flat(lat, lon):
    """Places on a map that keeps areas (km), its middle at 39° N, 96° W."""
    a, o, a0 = np.radians(lat), np.radians(np.asarray(lon) + 96), math.radians(39)
    k = np.sqrt(2 / (1 + math.sin(a0) * np.sin(a) + math.cos(a0) * np.cos(a) * np.cos(o))) * 6371.0
    return k * np.cos(a) * np.sin(o), k * (math.cos(a0) * np.sin(a) - math.sin(a0) * np.cos(a) * np.cos(o))


def ground(q, ms):
    """Km² times hours under the marks, overlaps once: looked at every 5 minutes."""
    import shapely

    at = {}
    for i, f in ms:
        t, lat, lon, east, north = (x[i] for x in q[:5])
        T = np.arange(math.ceil(t / 300) * 300, t + J.HOLDS, 300)
        c = J.KM * math.cos(math.radians(lat))
        la, lo = lat + north * (T - t) / 1000 / J.KM, lon + east * (T - t) / 1000 / c
        ends = [flat(la + s * f[1] / J.KM, lo + s * f[0] / c) for s in (-1, 1)]
        for k, x in enumerate(T.tolist()):
            at.setdefault(x, []).append(((ends[0][0][k], ends[0][1][k]), (ends[1][0][k], ends[1][1][k]), f))
    total = 0.0
    for g in at.values():
        if len(g) == 1:
            (a, b), (c, d), f = g[0]
            total += math.pi * f[2] ** 2 + 2 * f[2] * math.hypot(a - c, b - d)
        else:
            total += shapely.union_all([(shapely.LineString([a, b]) if a != b else shapely.Point(a)).buffer(f[2], quad_segs=16) for a, b, f in g]).area
    return total * 300 / 3600


def how_many(a):
    """Point marks at each level: levels far below what is counted aren't needed."""
    day, mine, grid, *_ = a
    begin, q = prepare.run.begins(day), J.table(mine)
    return [sum(begin <= q[0][i] < begin + 86400 for i in J.marks(q, h)) for h in grid]


def one_day(a):
    """Per kind and level: marks, right ones, tornadoes found, ground, marks in a line, right ones in a line."""
    day, mine, grid, tor, folder = a
    begin, points, line = prepare.run.begins(day), J.path(tor), Lines(day, folder)
    q, out = J.table(mine), {}
    for kind in KINDS:
        n, seen = np.zeros((6, len(grid))), {}
        for k, h in enumerate(grid):
            ms, found = marks(q, h, kind, line), set()
            for i, f in ms:
                if (i, f) not in seen:
                    seen[i, f] = right(q, i, f, points), kind != "point" and f != (0.0, 0.0, NEAR)
                r, inside = seen[i, f]
                if begin <= q[0][i] < begin + 86400:
                    n[0, k] += 1
                    n[1, k] += bool(r)
                    n[4, k] += inside
                    n[5, k] += inside and bool(r)
                found |= {tor[x]["id"] for x in r if tor[x]["day"] == day}
            n[2, k] = len(found)
            n[3, k] = ground(q, [x for x in ms if begin <= q[0][x[0]] < begin + 86400])
        out[kind] = n
    line.save()
    return out


def moved_to(n, row, goal):
    """All counts per day at the level where the sum of one of them (0 marks, 3 ground) is `goal`; between two levels in proportion."""
    m = n[row].sum(1)
    k = np.flatnonzero(m >= goal)
    if not len(k):
        raise SystemExit("too few rows for that")
    a, b = k[-1], min(k[-1] + 1, len(m) - 1)
    f = 0 if m[a] == m[b] else (m[a] - goal) / (m[a] - m[b])
    return n[:, a] * (1 - f) + n[:, b] * f


def main(work, listed_days, said, folder, processes=4, listed=False):
    days = sorted(set(open(listed_days).read().split()))
    q = pd.read_parquet(said)
    q = q[q.day.isin(set(days))].assign(id=lambda x: x.id.fillna("").astype(str))
    if listed:
        q = J.at_tornado(q)
    s = np.sort(q.score.to_numpy(float))[::-1]
    grid = np.unique(s[np.unique(np.geomspace(20, len(s), LEVELS).astype(int)) - 1])
    os.makedirs(folder, exist_ok=True)
    tor = prepare.tornadoes(work)
    by, none, todo = dict(tuple(q.groupby("day"))), q[:0], []
    for d in days:
        b = prepare.run.begins(d)
        todo.append((d, by.get(d, none), grid, [x for x in tor if x["t1"] > b - 7200 and x["t0"] < b + 93600], folder))
    with get_context("spawn").Pool(processes) as p:
        parts, m = [], np.sum(p.map(how_many, todo, chunksize=4), 0)
        grid = grid[max(0, np.flatnonzero(m >= MOST * len(days)).max(initial=0)) :]
        todo = [(d, x, grid, *y) for d, x, _, *y in todo]
        for k, r in enumerate(p.imap(one_day, todo)):
            parts.append(r)
            print(f"\r{k + 1} of {len(days)}", end="", file=sys.stderr, flush=True)
    n = {k: np.stack([p[k] for p in parts], 2) for k in KINDS}
    all_ = np.array([sum(x["day"] == d for x in tor) for d in days], float)
    on, big = np.ones(len(days)), np.ones(len(days))
    big[np.argsort(-all_, kind="stable")[:3]] = 0
    J.DRAWS = DRAWS
    w = J.draws(days)
    D = len(days)
    print(f"\n{D} days, {int(all_.sum())} tornadoes; the three biggest days have {int((all_ * (1 - big)).sum())}")

    def say(name, x):
        m, r, f, g, i, ri = x.sum(1)
        print(f"  {name:8s} {m / D:5.2f} marks a day | right {r:6.1f}, {100 * r / m:4.1f} of 100 | found {f:6.1f}, {100 * f / all_.sum():4.1f} of 100 | ground {g / D:6.0f} km²h a day | in a line {i:6.1f} marks, {ri:5.1f} right")

    def minus(name, x, y):
        out = []
        for o in (on, big):
            d = (x - y) * o
            v = (d @ w) / np.maximum(o @ w, 1)
            out.append(f"{d.sum():+.1f} in all, {d.sum() / o.sum():+.3f} a day [99%: {np.percentile(v, 0.5):+.3f} to {np.percentile(v, 99.5):+.3f}; 90%: {np.percentile(v, 5):+.3f} to {np.percentile(v, 95):+.3f}]")
        print(f"  {name}: {out[0]}; without the three biggest days {out[1]}")

    at = {k: moved_to(n[k], 0, GOAL * D) for k in KINDS}
    print(f"\nAt {GOAL} marks a day")
    for k in KINDS:
        say(k, at[k])
    for title, goal in ((f"At the ground of points at {GOAL} a day  <- decides", at["point"][3].sum()), (f"At the ground of stretches at {GOAL} a day", at["along"][3].sum())):
        x = {k: moved_to(n[k], 3, goal) for k in KINDS}
        print("\n" + title)
        for k in KINDS:
            say(k, x[k])
        for k in KINDS[1:]:
            minus(f"found, {k} minus points", x[k][2], x["point"][2])
        for k in KINDS[2:]:
            minus(f"found, along minus {k}", x["along"][2], x[k][2])


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if x != "--listed"]
    main(*a[:4], int(a[4]) if len(a) > 4 else 4, "--listed" in sys.argv)
