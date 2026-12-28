"""
Places where rotation shows in NOAA's national radar grids (MRMS), every 4 minutes, and what the fields around them look like
now and over the last 40 minutes. No storm outline and no storm list is needed. One parquet per day (12 to 12 UTC).

  python fields.py <folder> <list of days> [processes]

Everything at a time comes from files valid then or earlier; `ready` is when the last of them was uploaded, the earlier steps' files
included (a place's past uses them). ready.py puts it right in tables made before 2026-12-24 19:00 UTC.
"""
import bisect
import datetime as dt
import gzip
import os
import struct
import sys
import time
from collections import deque
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
from multiprocessing import get_context

import cv2
import numba as nb
import numpy as np
import pandas as pd

import png
from grids import BUCKET, get, listing

UTC = dt.timezone.utc
STEP, LEAD, TAIL = 240, 40 * 60, 45 * 60
LL, ML = "MergedAzShear_0-2kmAGL_00.50", "MergedAzShear_3-6kmAGL_00.50"
FIELDS = {
    "ll": LL, "ml": ML, "ref": "MergedReflectivityQCComposite_00.50", "mesh": "MESH_00.50", "vil": "VIL_00.50",
    "et18": "EchoTop_18_00.50",
}  # fmt: skip
LAT0, LON0 = 55.0, -130.0  # the grids' north-west corner
FLOOR, REF_FLOOR = 2.4, 35  # smoothed low-level shear (0.001/s) and reflectivity nearby that make a candidate
LAGS = (4, 8, 12, 16, 24, 32, 40)
PATCH, PATCH_FLOOR = 16, 4.0  # half the width of a kept picture (0.02° a point), and the smoothed shear from which one is kept
cv2.setNumThreads(1)


def grid(raw):
    """A grib2 message with a PNG in it → its bytes, bytes per point, and the value of every whole number: (r + n·2^e)/10^d."""
    g = gzip.decompress(raw)
    i, s = 16, {}
    while g[i : i + 4] != b"7777":
        n = struct.unpack(">I", g[i : i + 4])[0]
        s[g[i + 4]] = g[i : i + n]
        i += n
    r, e, d = struct.unpack(">fHH", s[5][11:19])
    e, d = (-(x & 0x7FFF) if x & 0x8000 else x for x in (e, d))
    if struct.unpack(">H", s[5][9:11])[0] != 41:
        raise ValueError("not a PNG")
    n, bpp = png.decode(s[7][5:])
    return n, bpp, (np.arange(256**bpp) * 2.0**e + r) / 10.0**d


class Shear:
    """
    A rotation grid. In full (0.005°, whole 0.001/s): table[n]. On 0.02°: highest and lowest, and sm, the highest sum of
    5 × 5 points, which is 25 times the mean over about 2.5 km.
    """

    def __init__(self, raw):
        n, bpp, v = grid(raw)
        if n.shape != (7000, 14000 * bpp):
            raise ValueError(f"shape {n.shape}")
        v = np.clip(np.rint(v), -100, 100).astype(np.int8)
        if bpp == 2:  # not seen so far
            n = (v[n[:, ::2].astype(np.uint16) * 256 + n[:, 1::2]].astype(np.int16) + 100).astype(np.uint8)
            v = np.clip(np.arange(256) - 100, -100, 100).astype(np.int8)
        nothing = int(np.flatnonzero(v == 0)[0]) if (v == 0).any() else 0
        self.n, self.table = n, v
        self.hi, self.lo, self.sm = pool4(n, n.view(np.uint32), v, nothing)


@nb.njit(cache=True)
def pool4(n, words, v, nothing):
    h, w = words.shape[0] // 4, words.shape[1]
    hi, lo, sm = np.zeros((h, w), np.int8), np.zeros((h, w), np.int8), np.zeros((h, w), np.int16)
    empty = np.uint32(nothing * 0x01010101)
    some = np.zeros((h + 2, w + 2), np.uint8)
    H, W = n.shape
    box, rows = np.zeros((8, 8), np.int64), np.zeros((8, 4), np.int64)
    for i in range(h):
        for k in range(4 * i, 4 * i + 4):
            r = words[k]
            for j in range(w):
                if r[j] != empty:
                    some[i + 1, j + 1] = 1
    for i in range(h):
        for j in range(w):
            if not (some[i + 1, j + 1] or some[i, j] or some[i, j + 1] or some[i, j + 2] or some[i + 1, j] or some[i + 1, j + 2] or some[i + 2, j] or some[i + 2, j + 1] or some[i + 2, j + 2]):
                continue
            # The tile with two points more on every side; outside the grid there is nothing.
            for a in range(8):
                k = 4 * i - 2 + a
                for b in range(8):
                    m = 4 * j - 2 + b
                    box[a, b] = v[n[k, m]] if 0 <= k < H and 0 <= m < W else 0
                for b in range(4):
                    rows[a, b] = box[a, b] + box[a, b + 1] + box[a, b + 2] + box[a, b + 3] + box[a, b + 4]
            x, y, z = -128, 127, -32768
            for a in range(4):
                for b in range(4):
                    x, y = max(x, box[a + 2, b + 2]), min(y, box[a + 2, b + 2])
                    z = max(z, rows[a, b] + rows[a + 1, b] + rows[a + 2, b] + rows[a + 3, b] + rows[a + 4, b])
            hi[i, j], lo[i, j], sm[i, j] = x, y, z
    return hi, lo, sm


@nb.njit(cache=True)
def pool2(n, words, bpp, table):
    """0.01° → 0.02°, the highest of 4, through a table. words: two points at a time."""
    h, w = words.shape[0] // 2, words.shape[1]
    o = np.empty((h, w), np.uint8)
    for i in range(h):
        a, b = words[2 * i], words[2 * i + 1]
        la, lb, last, first = a[0], b[0], np.uint8(0), True
        for j in range(w):
            if first or a[j] != la or b[j] != lb:
                la, lb, first, t = a[j], b[j], False, 0
                for y in (2 * i, 2 * i + 1):
                    for x in (2 * j, 2 * j + 1):
                        c = int(n[y, x]) if bpp == 1 else int(n[y, 2 * x]) * 256 + int(n[y, 2 * x + 1])
                        t = max(t, int(table[c]))
                last = np.uint8(t)
            o[i, j] = last
    return o


SCALE = {"ref": 2, "mesh": 2, "vil": 2, "et18": 10}  # steps per dBZ, mm, kg/m², km


def coarse(raw, f):
    n, bpp, v = grid(raw)
    if n.shape != (3500, 7000 * bpp):
        raise ValueError(f"shape {n.shape}")
    return pool2(n, n.view(np.uint32 if bpp == 2 else np.uint16), bpp, np.clip(np.rint(v * SCALE[f]), 0, 255).astype(np.uint8))


def find(sm, ref):
    """Rows and columns of the highest places within about 6 km, strong enough and with rain nearby."""
    top = cv2.dilate(sm, np.ones((7, 7), np.uint8))
    rain = cv2.dilate(ref, np.ones((7, 7), np.uint8)) >= REF_FLOOR * 2
    i, j = np.nonzero((sm == top) & (sm >= FLOOR * 25) & rain)
    keep, seen = [], set()
    for k in np.argsort(-sm[i, j], kind="stable"):  # equal neighbours: only one
        a, b = int(i[k]), int(j[k])
        if a < 40 or b < 40 or a >= sm.shape[0] - 40 or b >= sm.shape[1] - 40 or any((a + y, b + x) in seen for y in range(-3, 4) for x in range(-3, 4)):
            continue
        seen.add((a, b))
        keep.append(k)
    return i[keep], j[keep]


@nb.njit(cache=True)
def around(f, i, j, kx, radii):
    """Per place: highest, lowest, mean within each radius (km), and where the highest of the widest radius lies (km east, north)."""
    n, m = len(i), len(radii)
    o = np.zeros((n, 3 * m + 2), np.float32)
    for q in range(n):
        ky = 2.2239
        R = radii[m - 1]
        di, dj = int(R / ky) + 1, int(R / kx[q]) + 1
        hi, lo, su, c = np.full(m, -1e9), np.full(m, 1e9), np.zeros(m), np.zeros(m)
        bx, by, best = 0.0, 0.0, 1e9
        for a in range(max(0, i[q] - di), min(f.shape[0], i[q] + di + 1)):
            for b in range(max(0, j[q] - dj), min(f.shape[1], j[q] + dj + 1)):
                y, x = (i[q] - a) * ky, (b - j[q]) * kx[q]
                d = np.sqrt(x * x + y * y)
                if d > R:
                    continue
                v = float(f[a, b])
                if v > hi[m - 1] or (v == hi[m - 1] and d < best):
                    bx, by, best = x, y, d
                for r in range(m):
                    if d <= radii[r]:
                        hi[r], lo[r] = max(hi[r], v), min(lo[r], v)
                        su[r] += v
                        c[r] += 1
        for r in range(m):
            o[q, 3 * r], o[q, 3 * r + 1], o[q, 3 * r + 2] = hi[r], lo[r], su[r] / max(c[r], 1)
        o[q, 3 * m], o[q, 3 * m + 1] = bx, by
    return o


@nb.njit(cache=True)
def tight(a, table, i, j, kx):
    """Full-resolution shear within 6 km of a place: highest, mean of 2.5 km around it, size and shape of the core, the strongest opposite shear."""
    n = len(i)
    o = np.zeros((n, 8), np.float32)
    for q in range(n):
        ci, cj, k, ky = 4 * i[q] + 2, 4 * j[q] + 2, kx[q] / 4, 0.55597
        di, dj = int(6 / ky) + 1, int(6 / k) + 1
        hi, lo = -128, 127
        w = wx = wy = wxx = wyy = wxy = 0.0
        n4 = n8 = 0
        for y in range(ci - di, ci + di + 1):
            for x in range(cj - dj, cj + dj + 1):
                X, Y = (x - cj) * k, (ci - y) * ky
                if X * X + Y * Y > 36:
                    continue
                v = int(table[a[y, x]])
                hi, lo = max(hi, v), min(lo, v)
                if v >= 4:
                    n4 += 1
                    n8 += v >= 8
                    w += v
                    wx += v * X
                    wy += v * Y
                    wxx += v * X * X
                    wyy += v * Y * Y
                    wxy += v * X * Y
        o[q, 0], o[q, 1], o[q, 2], o[q, 3] = hi, lo, n4 * k * ky, n8 * k * ky
        if w > 0:
            mx, my = wx / w, wy / w
            xx, yy, xy = wxx / w - mx * mx, wyy / w - my * my, wxy / w - mx * my
            h, r = (xx + yy) / 2, np.sqrt(((xx - yy) / 2) ** 2 + xy * xy)
            o[q, 4], o[q, 5], o[q, 6], o[q, 7] = np.sqrt(max(h + r, 0)), np.sqrt(max(h - r, 0)), w * k * ky, 0.5 * np.arctan2(2 * xy, xx - yy)
    return o


def motion(now, before, seconds, i, j, kx):
    """How the rain around each place moved (km/s east and north), from the match of 90 km squares; one square per 0.6°, then the middle of the 9 around."""
    B, H, M = 30, 24, 20  # tiles of 30 points, half a square, farthest shift, in 0.02°
    a, b = now, before
    f = lambda x: np.maximum(x, 50).astype(np.float32)  # below 25 dBZ all is one
    tiles = {}
    for q in range(len(i)):
        for y in (-1, 0, 1):
            for x in (-1, 0, 1):
                tiles[(int(i[q]) // B + y, int(j[q]) // B + x)] = None
    for ti, tj in tiles:
        y, x = ti * B + B // 2, tj * B + B // 2
        if y - H - M < 0 or x - H - M < 0 or y + H + M >= a.shape[0] or x + H + M >= a.shape[1]:
            continue
        s = a[y - H : y + H, x - H : x + H]
        if (s >= 70).sum() < 40:
            continue
        c = cv2.matchTemplate(f(b[y - H - M : y + H + M, x - H - M : x + H + M]), f(s), cv2.TM_CCOEFF_NORMED)
        _, v, _, p = cv2.minMaxLoc(c)
        if v > 0.5:
            tiles[(ti, tj)] = (M - p[0], p[1] - M)  # points east, north
    u, v, n = np.zeros(len(i)), np.zeros(len(i)), np.zeros(len(i))
    for q in range(len(i)):
        g = [m for y in (-1, 0, 1) for x in (-1, 0, 1) if (m := tiles.get((int(i[q]) // B + y, int(j[q]) // B + x)))]
        n[q] = len(g)
        if g:
            m = np.median(np.array(g, float), 0)
            u[q], v[q] = m[0] * kx[q] / seconds, m[1] * 2.2239 / seconds
    few = n < 1
    if few.any() and (~few).any():
        u[few], v[few] = np.median(u[~few]), np.median(v[~few])
    return u, v, n


NEAR, WIDE = np.array([3.0, 7.0, 15.0]), np.array([5.0, 12.0, 30.0])


def names():
    o = ["ll_top", "ll_low", "ll_n4", "ll_n8", "ll_long", "ll_wide", "ll_sum", "ll_turn"]
    o += ["ml_top", "ml_low", "ml_n4", "ml_n8", "ml_long", "ml_wide", "ml_sum", "ml_turn"]
    for f, r in (("lls", NEAR), ("mls", NEAR), ("ref", WIDE), ("mesh", WIDE), ("vil", WIDE), ("et18", WIDE)):
        o += [f"{f}_{s}{int(k)}" for k in r for s in ("max", "min", "avg")] + [f"{f}_x", f"{f}_y"]
    return o


class Day:
    def __init__(self, day):
        self.b = dt.datetime.fromisoformat(day + "T12:00+00:00").timestamp()
        d = [dt.date.fromisoformat(day) + dt.timedelta(days=k) for k in (0, 1)]
        self.files = {}
        for f, p in FIELDS.items():
            self.files[f] = sorted(x for k in d for x in listing(f"CONUS/{p}/{k:%Y%m%d}/"))
        self.times = {f: [x[0] for x in v] for f, v in self.files.items()}

    def at(self, f, t, slack):
        """The newest file valid at t or up to 59 s later, not older than the slack."""
        k = bisect.bisect_right(self.times[f], t + 59) - 1
        return self.files[f][k] if k >= 0 and self.times[f][k] > t - slack else None

    def steps(self, begin=None, end=None):
        t = self.b - LEAD if begin is None else begin
        end = self.b + 86400 + TAIL if end is None else end
        while t < end:
            yield t, {f: self.at(f, t, 200) for f in FIELDS}
            t += STEP


def prepare(t, files):
    """Download and decode one step (in a thread)."""
    if any(files[f] is None for f in ("ll", "ref")):
        return t, None, None
    got, up = {}, 0
    for f, x in files.items():
        if x is None:
            continue
        try:
            raw = get(f"{BUCKET}/{x[2]}").content
            got[f] = Shear(raw) if f in ("ll", "ml") else coarse(raw, f)
        except Exception:
            if f in ("ll", "ref"):
                return t, None, None
            continue
        up = max(up, x[1])
    return t, up, got


def step(t, up, g, past, valid):
    """Candidates of one time with everything about them; past: earlier steps' coarse fields."""
    ll, ml = g["ll"], g.get("ml")
    sm = ll.sm
    msm = ml.sm if ml else np.zeros_like(sm)
    small = np.zeros_like(g["ref"])
    ref = g["ref"]
    i, j = find(sm, ref)
    keep = {"t": t, "sm": sm, "msm": msm, "ref": ref, "vil": g.get("vil", small), "et18": g.get("et18", small), "mesh": g.get("mesh", small)}
    if not len(i):
        return None, keep
    lat, lon = LAT0 - (i + 0.5) * 0.02, LON0 + (j + 0.5) * 0.02
    kx = 2.2239 * np.cos(np.radians(lat))
    cols = [tight(ll.n, ll.table, i, j, kx), tight(ml.n, ml.table, i, j, kx) if ml else np.full((len(i), 8), np.nan, np.float32)]
    for f, a, r, c in (("lls", sm, NEAR, 25), ("mls", msm, NEAR, 25), ("ref", ref, WIDE, 2), ("mesh", g.get("mesh", small), WIDE, 2), ("vil", g.get("vil", small), WIDE, 2), ("et18", g.get("et18", small), WIDE, 10)):
        x = around(a, i, j, kx, r)
        x[:, : 3 * len(r)] /= c
        cols.append(x)
    x = np.concatenate(cols, 1)
    out = {"t": np.full(len(i), int(t)), "ready": np.full(len(i), up), "valid": np.full(len(i), valid), "lat": lat, "lon": lon, "all": np.full(len(i), len(i))}
    out |= {n: x[:, k] for k, n in enumerate(names())}
    # Motion against the field 8 to 16 minutes ago, then the same places back in time, moving along.
    old = [p for p in past if 8 * 60 <= t - p["t"] <= 16 * 60]
    p = min(old, key=lambda p: abs(t - p["t"] - 12 * 60)) if old else None
    u, v, n = motion(ref, p["ref"], t - p["t"], i, j, kx) if p else (np.full(len(i), np.nan),) * 3
    out |= {"u": u, "v": v, "tiles": n}
    for lag in LAGS:
        p = next((p for p in past if t - p["t"] == lag * 60), None)
        for f in ("sm", "msm", "ref", "vil", "et18", "mesh"):
            if p is None or not np.isfinite(u).all():
                out[f"{f}_{lag}"] = np.full(len(i), np.nan)
                continue
            a = np.clip(np.rint(i + v * lag * 60 / 2.2239).astype(int), 0, sm.shape[0] - 1)
            b = np.clip(np.rint(j - u * lag * 60 / kx).astype(int), 0, sm.shape[1] - 1)
            r = np.array([4.0 + lag / 10]) if f in ("sm", "msm") else np.array([12.0])
            out[f"{f}_{lag}"] = around(p[f], a, b, kx, r)[:, 0] / {"sm": 25, "msm": 25, "et18": 10}.get(f, 2)
    # How rotation is spread around: other candidates within 20, 40 and 100 km.
    d = np.hypot((lat[:, None] - lat) * 111.195, (lon[:, None] - lon) * 111.195 * np.cos(np.radians(lat))[:, None])
    for r in (20, 40, 100):
        out[f"others_{r}"] = (d < r).sum(1) - 1
    strong = np.where(d + 1e9 * np.eye(len(i)) < 40, out["ll_top"][None, :], 0)
    out["others_top"] = strong.max(1)
    # Small pictures for later: both rotations (0.1 of 0.001/s), rain (half dBZ), VIL (half kg/m²).
    tenth = lambda p: np.clip(np.rint(p / 2.5) + 100, 0, 255).astype(np.uint8)
    out["picture"] = [None] * len(i)
    for k in np.flatnonzero(sm[i, j] >= PATCH_FLOOR * 25):
        c = (slice(i[k] - PATCH, i[k] + PATCH), slice(j[k] - PATCH, j[k] + PATCH))
        out["picture"][k] = b"".join(p.tobytes() for p in (tenth(sm[c]), tenth(msm[c]), ref[c], keep["vil"][c]))
    q = pd.DataFrame(out)
    return q.astype({c: np.float32 for c in q if c not in ("t", "ready", "valid", "lat", "lon", "all", "picture")}), keep


def run(day, begin=None, end=None, ahead=2):
    D = Day(day)
    past, parts, missing, latest = deque(maxlen=max(LAGS) * 60 // STEP), [], 0, [0]
    with ThreadPoolExecutor(ahead) as ex:
        todo, wait = D.steps(begin, end), deque()
        for t, files in todo:
            wait.append((files, ex.submit(prepare, t, files)))
            if len(wait) > ahead:
                files, w = wait.popleft()
                missing += _take(w.result(), files, past, parts, latest)
        for files, w in wait:
            missing += _take(w.result(), files, past, parts, latest)
    return (pd.concat(parts, ignore_index=True) if parts else pd.DataFrame({"t": []})), missing


def _take(r, files, past, parts, latest):
    t, up, g = r
    if g is None:
        return 1
    latest[0] = max(latest[0], up)
    q, keep = step(t, latest[0], g, list(past), files["ll"][0])
    past.append(keep)
    if q is not None:
        parts.append(q)
    return 0


def one(a):
    folder, day = a
    o = f"{folder}/{day}.parquet"
    if os.path.exists(o):
        return day, -1, 0, 0
    s = time.time()
    try:
        q, missing = run(day)
    except Exception as e:  # said aloud, and tried again next time
        return day, f"{type(e).__name__}: {e}"[:200], 0, 0
    if len(q):
        q = q.assign(row=np.arange(len(q)))
        q[q.picture.notna()][["row", "t", "lat", "lon", "picture"]].to_parquet(f"{folder}/pictures-{day}.parquet", compression="zstd")
        q = q.drop(columns="picture")
    q.attrs = {"missing": missing}
    q.to_parquet(o + ".part", compression="zstd")
    os.rename(o + ".part", o)
    return day, len(q), missing, round(time.time() - s)


if __name__ == "__main__":
    folder, days = sys.argv[1], open(sys.argv[2]).read().split()
    os.makedirs(folder, exist_ok=True)
    closed = set() if os.environ.get("OPEN") == "1" else set(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "closed-days.txt")).read().split())
    days = [d for d in days if d not in closed and not os.path.exists(f"{folder}/{d}.parquet")]
    # A killed process ends the whole run with an error instead of leaving it waiting; started again, it goes on where it was.
    with ProcessPoolExecutor(int(sys.argv[3]) if len(sys.argv) > 3 else 4, mp_context=get_context("spawn"), max_tasks_per_child=6) as p:
        todo = deque(days)
        going, k = {p.submit(one, (folder, todo.popleft())) for _ in range(min(4, len(todo)))}, 0
        while going:
            f = next(as_completed(going))
            going.remove(f)
            k += 1
            print(k, "/", len(days), *f.result(), flush=True)
            if todo:
                going.add(p.submit(one, (folder, todo.popleft())))
