"""
Reads the scans of pick.py's or second_rows.py's jobs: each look as it is, and, for learning, once more as from farther away (far.py).

  python read.py <folder with jobs.json, moments.parquet> <learn|as-is> [processes]

<folder>/<n>.bin     looks one after another, 5 × 72 × 72 bytes
<folder>/<n>.jsonl   per scan: key, start, end (last ray of the two lowest tilts), looks [moment, which look, number in the file, 0: as it is, 1: farther]
It picks up where it stopped. learn: <folder>/farther.json gets the new distance of every moment that has one (seeded, the same for its three looks).
"""
import glob
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Process

import numpy as np
import pandas as pd

import far as F

SIZE = 5 * F.N * F.N


def distances(folder):
    km = pd.read_parquet(f"{folder}/moments.parquet", columns=["km"]).km.to_numpy()
    r = np.random.default_rng(20261225).random(len(km))
    return {int(i): float(max(km[i] + 25, 70) + r[i] * (150 - max(km[i] + 25, 70))) for i in np.flatnonzero((km >= 25) & (km <= 100))}


def looks(key, cells, to):
    """Cells within 8 km share what is unpacked; looks of the same storm less than 300 m apart are one picture."""
    buf = F.L.fetch(key)
    if buf is None:
        raise ValueError("no file")
    out, end, groups, same = [], None, [], {}
    for c in cells:
        a, r = np.radians(c[2]), c[3] / 1000
        x, y = r * np.sin(a), r * np.cos(a)
        g = next((g for g in groups if not to and np.hypot(x - g[0], y - g[1]) <= 8), None)
        if g is None:
            g = (x, y, c, [])
            groups.append(g)
        g[3].append((c, x, y))
    for *_, first, members in groups:
        n, j, az, m, *_ = first
        r0 = m / 1000
        r1 = max(r0 + to[n] - to["km"][n], r0 + 10) if n in to else None  # the older looks keep their own distance to the newest one's
        v = F.Volume(buf, az, r0, F.highest(r0, r1) if r1 else 1.6, 0.0 if to else 8.0)
        if len(v.tilts) < 2:
            continue
        end = max(end or 0, v.tilts[0]["end"], v.tilts[1]["end"])
        own = [v.own(0), v.own(1)]
        for (n, j, a, m, east, north), x, y in members:
            k = (round(x / 0.3), round(y / 0.3), round(east), round(north))
            if k not in same:
                same[k] = F.square(own, a, m / 1000, east, north, az)
            out.append((n, j, 0, same[k]))
        if r1:
            g = np.random.default_rng([n, j])
            out.append((n, j, 1, F.square([v.view(k, r1, east, north, g) for k in (0, 1)], az, r1, east, north)))
    return out, end


def work(js, out, to):
    kept = len({q[2] for l in open(out + ".jsonl") for q in json.loads(l).get("looks", [])}) if os.path.exists(out + ".jsonl") else 0
    with open(out + ".bin", "ab") as b:
        b.truncate(kept * SIZE)
    with open(out + ".jsonl", "a") as f, open(out + ".bin", "ab") as b, ThreadPoolExecutor(2) as ex:
        ahead = [ex.submit(looks, j["key"], j["cells"], to) for j in js[:2]]
        for i, j in enumerate(js):
            if i + 2 < len(js):
                ahead.append(ex.submit(looks, js[i + 2]["key"], js[i + 2]["cells"], to))
            row = {"key": j["key"], "start": j["start"]}
            try:
                got, row["end"] = ahead.pop(0).result()
                where = {}
                for *_, s in got:
                    if id(s) not in where:
                        where[id(s)] = kept + len(where)
                        b.write(s.tobytes())
                b.flush()
                row["looks"], kept = [[n, q, where[id(s)], w] for n, q, w, s in got], kept + len(where)
            except Exception as e:  # one broken file mustn't stop the rest
                row["why"] = f"{type(e).__name__}: {e}"[:120]
            f.write(json.dumps(row) + "\n")
            f.flush()


if __name__ == "__main__":
    folder, what, *n = sys.argv[1:]
    n, to = int(n[0]) if n else 4, {}
    if what == "learn":
        assert pd.read_parquet(f"{folder}/moments.parquet", columns=["day"]).day.max() < "2023"
        to = distances(folder)
        json.dump(to, open(f"{folder}/farther.json", "w"))
        to["km"] = pd.read_parquet(f"{folder}/moments.parquet", columns=["km"]).km.to_numpy()
    done = {json.loads(l)["key"] for f in glob.glob(f"{folder}/*.jsonl") for l in open(f) if l.endswith("\n")}
    js = [j for j in json.load(open(f"{folder}/jobs.json")) if j["key"] not in done]
    ps = [Process(target=work, args=(js[i::n], f"{folder}/{i}", to)) for i in range(n)]
    [p.start() for p in ps]
    [p.join() for p in ps]
    print("read", len(js))
