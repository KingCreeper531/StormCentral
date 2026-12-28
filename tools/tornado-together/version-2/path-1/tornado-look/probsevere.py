"""NOAA's ProbTor for the same storms: the highest value of the ProbSevere objects at or within 5 km of a storm's place."""
import datetime as dt
import json
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Process

import numpy as np

import radar

BUCKET = "https://noaa-mrms-pds.s3.amazonaws.com"
NEAR_KM = 5
UTC = dt.timezone.utc
# Files copied into the archive later have lost their upload time: the slow end of the usual delay.
USUAL_DELAY, REAL_WITHIN = 120, 1800


def files(day):
    """[(valid time, upload time, key)] of a UTC day."""
    out = []
    for k, up, _ in radar.listing(BUCKET, f"ProbSevere/{day:%Y%m%d}/"):
        m = re.search(r"PROBSEVERE_(\d{8}_\d{6})\.json$", k)
        if m:
            t = dt.datetime.strptime(m[1], "%Y%m%d_%H%M%S").replace(tzinfo=UTC).timestamp()
            out.append((t, up if t < up < t + REAL_WITHIN else t + USUAL_DELAY, k))
    return out


def values(raw, lat, lon):
    """ProbTor (%) at each place, 0 without an object, and how many objects the file has."""
    import orjson
    import shapely

    fs = orjson.loads(raw)["features"]
    if not fs:
        return np.zeros(len(lat)), 0
    p = np.array([float(f["models"]["probtor"]["PROB"]) for f in fs])
    shapes = []
    for f in fs:
        g = f["geometry"]
        ring = g["coordinates"][0] if g["type"] == "Polygon" else max((x[0] for x in g["coordinates"]), key=len)
        shapes.append(np.asarray(ring, float))
    out = np.zeros(len(lat))
    box = np.array([[r[:, 1].min(), r[:, 1].max(), r[:, 0].min(), r[:, 0].max()] for r in shapes])
    for i, (a, o) in enumerate(zip(lat, lon)):
        c = np.cos(np.radians(a))
        dy, dx = NEAR_KM / 111.195, NEAR_KM / (111.195 * c)
        for j in np.flatnonzero((box[:, 0] - dy <= a) & (a <= box[:, 1] + dy) & (box[:, 2] - dx <= o) & (o <= box[:, 3] + dx)):
            if p[j] <= out[i]:
                continue
            r = shapes[j]
            poly = shapely.Polygon(np.c_[(r[:, 0] - o) * 111.195 * c, (r[:, 1] - a) * 111.195])
            if poly.distance(shapely.Point(0, 0)) <= NEAR_KM:
                out[i] = p[j]
    return out, len(fs)


def _work(jobs, out):
    done = set()
    if os.path.exists(out):
        with open(out) as f:
            done = {json.loads(l)["key"] for l in f if l.endswith("\n")}
    jobs = [j for j in jobs if j["key"] not in done]
    with ThreadPoolExecutor(12) as ex, open(out, "a") as f:
        for at in range(0, len(jobs), 48):
            part = jobs[at : at + 48]
            for j, r in zip(part, ex.map(lambda j: radar.get(f"{BUCKET}/{j['key']}"), part)):
                row = {"key": j["key"], "t": j["t"], "up": j["up"]}
                try:
                    p, row["objects"] = values(r.content, j["lat"], j["lon"])
                    row["p"] = {s: float(x) for s, x in zip(j["storms"], p) if x > 0}
                except Exception as e:
                    row["why"] = f"{type(e).__name__}: {e}"[:200]
                f.write(json.dumps(row) + "\n")


def run(jobs, folder, workers=4):
    """jobs: [{ key, t, up, storms: [name…], lat, lon }]"""
    os.makedirs(folder, exist_ok=True)
    ps = [Process(target=_work, args=(jobs[i::workers], f"{folder}/{i}.jsonl")) for i in range(workers)]
    for p in ps:
        p.start()
    for p in ps:
        p.join()


if __name__ == "__main__":
    run(json.load(open(sys.argv[1])), sys.argv[2])
