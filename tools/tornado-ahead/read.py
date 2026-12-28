"""
Reads the scans of pick.py's jobs and lays every look on a square around the place where the storm's tornado usually is, motion up.

  python read.py <folder with jobs.json> <decode.cjs> [processes]

<folder>/<n>.npy.part   looks one after another, 5 × 72 × 72 bytes each (0 missing, 1 to 255 evenly over RANGES)
<folder>/<n>.jsonl      per scan: key, start, end (last ray), and [moment, which look, number in the file, azimuth of the motion against the beam]
It picks up where it stopped.
"""
import glob
import json
import os
import sys
import types
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Process

import numpy as np

PATH1 = os.environ["PATH1"]
sys.path[:0] = [f"{PATH1}/tools/tornado-look/v2", f"{PATH1}/tools/tornado-look"]
sys.modules.setdefault("train", types.ModuleType("train"))

N, STEP = 72, 0.75  # 54 km; the network sees 48 of them, the rest is room for moving and turning
# Reflectivity, velocity without the storm's motion, turning (1/s x 1000) of both tilts, correlation coefficient.
RANGES = [(-32.0, 80.0), (-60.0, 60.0), (-15.0, 25.0), (-15.0, 25.0), (0.2, 1.05)]
SUB = (np.arange(N * 3) + 0.5) * STEP / 3 - N * STEP / 2


def turning(x, km):
    """Change of velocity across the beam, fitted over about 1.5 km, where there is an echo (turn.py's own steps)."""
    from turn import slope, three

    out = []
    for tilt in (0, 1):
        s = slope(three(np.where(np.nan_to_num(x[tilt], nan=-99) >= 5, x[2 + tilt], np.nan)), km) * 1000
        s[:, km < 5] = np.nan
        out.append(s)
    return out


def square(x, az, range_m, east, north):
    """x: one storm's 14 × 120 × 240, its middle at az and range. → 5 × 72 × 72 bytes, up is where the storm goes."""
    km = np.maximum((range_m - 30000) / 1000 + (np.arange(240) + 0.5) * 0.25, 0.5)
    rays = np.radians(az - 30 + (np.arange(120) + 0.5) * 0.5)
    v = x[2] - (east * np.sin(rays) + north * np.cos(rays))[:, None]
    layers = [x[0], v, *turning(x, km), x[6]]
    speed = np.hypot(east, north)
    ue, un = (east / speed, north / speed) if speed > 1 else (0.0, 1.0)
    up, side = -SUB[:, None], SUB[None, :]  # row 0 is farthest ahead, column 0 farthest left
    r0, a0 = range_m / 1000, np.radians(az)
    e = r0 * np.sin(a0) + up * ue + side * un
    n = r0 * np.cos(a0) + up * un - side * ue
    r = np.hypot(e, n)
    da = (np.degrees(np.arctan2(e, n)) - az + 180) % 360 - 180
    i, j = np.floor((da + 30) * 2).astype(int), np.floor((r - (r0 - 30)) * 4).astype(int)
    inside = (i >= 0) & (i < 120) & (j >= 0) & (j < 240)
    i, j = np.clip(i, 0, 119), np.clip(j, 0, 239)
    out = np.zeros((5, N, N), np.uint8)
    for c, (a, (lo, hi)) in enumerate(zip(layers, RANGES)):
        z = np.where(inside, a[i, j], np.nan).reshape(N, 3, N, 3).transpose(0, 2, 1, 3).reshape(N, N, 9)
        ok = np.isfinite(z)
        if c in (2, 3):
            q = np.where(ok, z, -np.inf).max(2)  # the strongest turning of a square, so that small ones stay
        else:
            q = np.where(ok, z, 0).sum(2) / np.maximum(ok.sum(2), 1)
        there = ok.any(2)
        out[c] = np.where(there, 1 + np.round((np.clip(np.where(there, q, lo), lo, hi) - lo) / (hi - lo) * 254), 0)
    return out


def work(js, out, decoder, ahead=8):
    import radar
    import scan

    dec = radar.Decoder(decoder)
    size = 5 * N * N
    # A stop in the middle leaves looks without their line: cut them off.
    kept = sum(len(json.loads(l).get("looks", [])) for l in open(out + ".jsonl")) if os.path.exists(out + ".jsonl") else 0
    with open(out + ".bin", "ab") as b:
        b.truncate(kept * size)
    with ThreadPoolExecutor(ahead) as ex, open(out + ".jsonl", "a") as f, open(out + ".bin", "ab") as b:
        it, waiting = iter(js), []

        def more():
            while len(waiting) < ahead and (j := next(it, None)):
                waiting.append((j, ex.submit(radar.fetch, j["key"], [None, None], j["vel"])))

        more()
        while waiting:
            j, fut = waiting.pop(0)
            more()
            row = {"key": j["key"], "start": j["start"]}
            try:
                buf, kdp, vel = fut.result()
                if buf is None:
                    raise ValueError("no file")
                info, data, end = scan.decode(dec, j["key"], buf, kdp, [(c[2], c[3]) for c in j["cells"]], vel)
                if data is None or not all(info.get("guided") or [0]):
                    raise ValueError(info.get("why") or "no velocity guide")
                looks = [square(x, c[2], c[3], c[4], c[5]).tobytes() for x, c in zip(data, j["cells"])]
                b.write(b"".join(looks))
                b.flush()
                row["end"] = end
                row["looks"] = [[c[0], c[1], kept + i] for i, c in enumerate(j["cells"])]
                kept += len(looks)
            except Exception as e:  # one broken file mustn't stop the rest
                row["why"] = f"{type(e).__name__}: {e}"[:120]
                if dec.p.poll() is not None:
                    dec = radar.Decoder(decoder)
            f.write(json.dumps(row) + "\n")
            f.flush()
    dec.close()


if __name__ == "__main__":
    folder, decoder, *n = sys.argv[1:]
    n = int(n[0]) if n else 4
    js = json.load(open(f"{folder}/jobs.json"))
    done = {(c[0], c[1]) for f in glob.glob(f"{folder}/*.jsonl") for l in open(f) if l.endswith("\n") for c in json.loads(l).get("looks", [])}
    js = [j | {"cells": c} for j in js if (c := [c for c in j["cells"] if (c[0], c[1]) not in done])]
    ps = [Process(target=work, args=(js[i::n], f"{folder}/{i}", decoder)) for i in range(n)]
    [p.start() for p in ps]
    [p.join() for p in ps]
    print("read", len(js))
