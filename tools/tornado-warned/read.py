"""
Cuts the looks out of the raw volumes: 40 x 40 km around the moved place, motion up, two tilts, five layers.

  python read.py <folder with jobs.json> [processes]

<folder>/<n>.bin     looks one after another, 10 x 80 x 80 bytes (first tilt's five layers, then the second's; 0: nothing there)
<folder>/<n>.jsonl   per volume: when its cuts ended, what the control gets, and [moment, look, number in the file, beam ahead, beam right, the couplet's difference at the first tilt]
It picks up where it stopped.
"""
import glob
import json
import os
import sys
import time
import warnings
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Process

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.environ["PATH1"] + "/tools/tornado-look"]
warnings.filterwarnings("ignore", category=RuntimeWarning)
KM, N, STEP = 111.195, 80, 0.5
# Reflectivity, velocity without the storm's motion, spectrum width, correlation, change of velocity across the beam (1/s x 1000).
RANGES = [(-32.0, 80.0), (-60.0, 60.0), (0.0, 16.0), (0.2, 1.05), (-15.0, 25.0)]
SUB = (np.arange(2 * N) + 0.5) * STEP / 2 - N * STEP / 2
WANT = ("REF", "VEL", "SW", "RHO")
FIRST, MORE = 6_500_000, 3_000_000


def tilts(cuts):
    """The first Doppler cut and the first one a tilt higher, each with the cut that has its reflectivity and correlation."""
    got, last = [], None
    for c in sorted(cuts, key=lambda c: c["t"]):
        if "RHO" in c and "REF" in c:
            last = c
        if "VEL" in c and "SW" in c and last is not None and abs(last["el"] - c["el"]) < 0.2:
            if not got or (len(got) == 1 and 0.2 < c["el"] - got[0][0]["el"] < 1.3):
                got.append((c, last))
        if len(got) == 2:
            break
    return got


def layers(c, s, d, east, north):
    import level2 as L
    import look as K

    r = c["VEL_r"]
    k = (r > max(d - 34, 2)) & (r < d + 34)
    r, v = r[k], c["VEL"][:, k]
    rr = s["REF_r"]
    j = np.clip(np.rint((r - rr[0]) / (rr[1] - rr[0])).astype(int), 0, s["REF"].shape[1] - 1)
    # The reflectivity of the other cut: its nearest ray.
    i = np.abs((c["az"][:, None] - s["az"][None] + 180) % 360 - 180).argmin(1)
    v = L.dealias(np.where(np.nan_to_num(s["REF"][i][:, j], nan=-99) >= 5, v, np.nan), c["nyq"])
    az = np.radians(c["az"][0] + np.r_[0, np.cumsum((np.diff(c["az"]) + 180) % 360 - 180)])
    # Which fold the whole patch lies on is open: the one nearest to the storm's own motion.
    if c["nyq"] > 5 and np.isfinite(v).any():
        own = east * np.sin(az) + north * np.cos(az)
        v = v - 2 * c["nyq"] * np.round(np.nanmedian(v - own[:, None]) / (2 * c["nyq"]))
    turn = K.shear(v.astype(float), az, r.astype(float)) * 1000
    return [(s["az"], rr, s["REF"]), (c["az"], r, v), (c["az"], c["SW_r"], c["SW"]), (s["az"], s["RHO_r"], s["RHO"]), (c["az"], r, turn)]


def couplet(L, x0, y0):
    """
    The simple opponent (storm-eyes-b, draw.py): the largest cyclonic difference between two beams at the same range, at most
    2.5 km apart, both within 5 km of the place, after a median over 3 gates along the beam. m/s; 0 if there is none.
    """
    import level2 as L2

    az, r, v = L[1]
    a = np.radians(az[0] + np.r_[0, np.cumsum((np.diff(az) + 180) % 360 - 180)])
    pad = np.pad(v, ((0, 0), (1, 1)), constant_values=np.nan)
    m = L2.middle(np.stack([pad[:, :-2], v, pad[:, 2:]]).astype(np.float32))
    m[~np.isfinite(v)] = np.nan
    m[np.hypot(np.sin(a)[:, None] * r - x0, np.cos(a)[:, None] * r - y0) >= 5] = np.nan
    best = 0.0
    for n in range(1, min(40, len(a))):
        apart = (a[n:] - a[:-n])[:, None] * r
        d = np.where(apart <= 2.5, m[n:] - m[:-n], np.nan)
        if not (apart <= 2.5).any():
            break
        if np.isfinite(d).any():
            best = max(best, float(np.nanmax(d)))
    return best


def picture(L, x0, y0, east, north):
    speed = np.hypot(east, north)
    ue, un = (east / speed, north / speed) if speed > 1 else (0.0, 1.0)
    up, side = -SUB[:, None], SUB[None, :]  # row 0 is farthest ahead, column 0 farthest left
    X, Y = x0 + up * ue + side * un, y0 + up * un - side * ue
    R, A = np.hypot(X, Y), np.degrees(np.arctan2(X, Y)) % 360
    out = np.zeros((len(RANGES), N, N), np.uint8)
    for c, ((az, r, f), (lo, hi)) in enumerate(zip(L, RANGES)):
        o = np.argsort(az)
        s = np.r_[az[o][-1] - 360, az[o], az[o][0] + 360]
        i = np.clip(np.searchsorted(s, A), 1, len(s) - 1)
        i = np.where(A - s[i - 1] < s[i] - A, i - 1, i)
        off = np.abs(s[i] - A) > 1.2
        i = np.r_[o[-1], o, o[0]][i]
        j = np.rint((R - r[0]) / (r[1] - r[0])).astype(int)
        z = np.where(off | (j < 0) | (j >= f.shape[1]), np.nan, f[i, np.clip(j, 0, f.shape[1] - 1)])
        if c == 1:
            z = z - (east * X + north * Y) / R
        z = z.reshape(N, 2, N, 2).transpose(0, 2, 1, 3).reshape(N, N, 4)
        ok = np.isfinite(z)
        q = np.where(ok, z, -np.inf).max(2) if c == 4 else np.where(ok, z, 0).sum(2) / np.maximum(ok.sum(2), 1)
        there = ok.any(2)
        out[c] = np.where(there, 1 + np.round((np.clip(np.where(there, q, lo), lo, hi) - lo) / (hi - lo) * 254), 0)
    b = np.array([x0, y0]) / max(np.hypot(x0, y0), 1e-6)
    return out, (float(b[0] * ue + b[1] * un), float(b[0] * un - b[1] * ue))


def where(site, lat, lon):
    from storms import RADARS

    la, lo = RADARS[site]
    return (lon - lo) * KM * np.cos(np.radians((lat + la) / 2)), (lat - la) * KM


def one(job, buf, more):
    """All looks of a volume. more(n): the bytes from n on, a piece."""
    import level2 as L

    cells = [(c, *where(job["site"], c[3] + c[6] * (job["start"] + 30 - c[2]) / 1000 / KM, c[4] + c[5] * (job["start"] + 30 - c[2]) / 1000 / KM / np.cos(np.radians(c[3])))) for c in job["cells"]]
    a = np.array([np.degrees(np.arctan2(x, y)) for _, x, y in cells])
    d = np.array([np.hypot(x, y) for _, x, y in cells])
    half = np.where(d > 34, np.degrees(np.arcsin(np.minimum(30 / np.maximum(d, 30), 1))) + 2, 181)
    mid = np.degrees(np.angle(np.exp(1j * np.radians(a)).mean()))
    all_ = min(float((np.abs((a - mid + 180) % 360 - 180) + half).max()), 181)
    for k in range(4):
        cuts = L.volume(buf, mid, all_, want=WANT, top=1.9)
        two = tilts(cuts)
        if len(two) == 2 or not (b := more(len(buf))):
            break
        buf += b
    if len(two) < 2:
        raise ValueError(f"{len(two)} tilts")
    info = {"end": [two[0][0]["end"], two[1][0]["end"]], "el": [round(c["el"], 2) for c, _ in two], "nyq": [round(c["nyq"], 1) for c, _ in two], "rays": [len(c["az"]) for c, _ in two], "bytes": len(buf)}
    out = []
    for (c, *_), az, dist, h in zip(cells, a, d, half):
        pics, dv = [], []
        for v, s in two:
            cut = {}
            for name, q in (("v", v), ("s", s)):
                keep = np.abs((q["az"] - az + 180) % 360 - 180) <= h
                cut[name] = {k: (z[keep] if k == "az" or k in WANT else z) for k, z in q.items()}
            if min(len(cut["v"]["az"]), len(cut["s"]["az"])) < 8:
                raise ValueError("no rays there")
            b = v["t"] - c[2]
            x0, y0 = where(job["site"], c[3] + c[6] * b / 1000 / KM, c[4] + c[5] * b / 1000 / KM / np.cos(np.radians(c[3])))
            ls = layers(cut["v"], cut["s"], dist, c[5], c[6])
            p, beam = picture(ls, x0, y0, c[5], c[6])
            if not dv:
                dv.append(round(couplet(ls, x0, y0), 1))
            pics.append(p)
        out.append((np.concatenate(pics), beam, dv[0]))
    return info, out


def fetch(key):
    import radar

    r = radar.get(f"{radar.L2}/{key}", {"Range": f"bytes=0-{FIRST - 1}"})
    return None if r is None else r.content


def rest(key):
    import radar

    def f(n):
        r = radar.get(f"{radar.L2}/{key}", {"Range": f"bytes={n}-{n + MORE - 1}"})
        return b"" if r is None else r.content

    return f


def work(js, out, ahead=6):
    size = 10 * N * N
    kept = sum(len(json.loads(l).get("looks", [])) for l in open(out + ".jsonl")) if os.path.exists(out + ".jsonl") else 0
    with open(out + ".bin", "ab") as b:
        b.truncate(kept * size)
    with ThreadPoolExecutor(ahead) as ex, open(out + ".jsonl", "a") as f, open(out + ".bin", "ab") as b:
        it, waiting = iter(js), []

        def more():
            while len(waiting) < ahead and (j := next(it, None)):
                waiting.append((j, ex.submit(fetch, j["key"])))

        more()
        while waiting:
            j, fut = waiting.pop(0)
            more()
            row = {"key": j["key"], "start": j["start"]}
            t = time.time()
            try:
                buf = fut.result()
                row["wait"] = round(time.time() - t, 2)
                if buf is None:
                    raise ValueError("no file")
                info, looks = one(j, buf, rest(j["key"]))
                b.write(b"".join(p.tobytes() for p, *_ in looks))
                b.flush()
                row |= info
                row["looks"] = [[c[0], c[1], kept + i, round(q[0], 3), round(q[1], 3), dv] for i, (c, (_, q, dv)) in enumerate(zip(j["cells"], looks))]
                kept += len(looks)
            except Exception as e:  # one broken file mustn't stop the rest
                row["why"] = f"{type(e).__name__}: {e}"[:120]
            row["s"] = round(time.time() - t, 2)
            f.write(json.dumps(row) + "\n")
            f.flush()


if __name__ == "__main__":
    folder, *n = sys.argv[1:]
    n = int(n[0]) if n else 4
    js = json.load(open(f"{folder}/jobs.json"))
    done = {json.loads(l)["key"] for f in glob.glob(f"{folder}/*.jsonl") for l in open(f) if l.endswith("\n")}
    js = [j for j in js if j["key"] not in done]
    ps = [Process(target=work, args=(js[i::n], f"{folder}/{i}")) for i in range(n)]
    [p.start() for p in ps]
    [p.join() for p in ps]
    print("read", len(js))
