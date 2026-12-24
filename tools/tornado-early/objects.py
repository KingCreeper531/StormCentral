"""Every storm object of NOAA's ProbSevere files, one parquet per UTC day: all its numbers, its place and its outline's shape."""
import datetime as dt
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import orjson
import pandas as pd
import requests

BUCKET = "https://noaa-mrms-pds.s3.amazonaws.com"
UTC = dt.timezone.utc
USUAL_DELAY, REAL_WITHIN = 120, 1800
S = requests.Session()
S.mount("https://", requests.adapters.HTTPAdapter(pool_maxsize=16))


def get(url, **kw):
    for k in range(5):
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


def listing(prefix):
    out, token = [], None
    while True:
        q = {"list-type": 2, "prefix": prefix, **({"continuation-token": token} if token else {})}
        x = get(BUCKET + "/", params=q).text
        for k, u in zip(re.findall("<Key>([^<]*)", x), re.findall("<LastModified>([^<]*)", x)):
            m = re.search(r"(\d{8})[_-](\d{6})\.", k)
            if m:
                t = dt.datetime.strptime(m[1] + m[2], "%Y%m%d%H%M%S").replace(tzinfo=UTC).timestamp()
                up = dt.datetime.fromisoformat(u.replace("Z", "+00:00")).timestamp()
                out.append((t, up if t < up < t + REAL_WITHIN else t + USUAL_DELAY, k))
        m = re.search("<NextContinuationToken>([^<]*)", x)
        if not m:
            return sorted(out)
        token = m[1]


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        m = re.search(r"/ *(-?[\d.]+) *km", str(x))  # beam height: "0.82 kft / 0.25 km"
        return float(m[1]) if m else np.nan


def shape(g):
    """Middle, area (km²), length and width of the outline (km), direction of its long side."""
    r = np.asarray(g["coordinates"][0] if g["type"] == "Polygon" else max((x[0] for x in g["coordinates"]), key=len), float)
    lo, la = r[:, 0], r[:, 1]
    c = np.cos(np.radians(la.mean()))
    x, y = (lo - lo.mean()) * 111.195 * c, (la - la.mean()) * 111.195
    w = x[:-1] * y[1:] - x[1:] * y[:-1]
    a = w.sum() / 2
    if abs(a) < 1e-6:
        return la.mean(), lo.mean(), 0.0, 0.0, 0.0, 0.0
    cx, cy = ((x[:-1] + x[1:]) * w).sum() / (6 * a), ((y[:-1] + y[1:]) * w).sum() / (6 * a)
    v, e = np.linalg.eigh(np.cov(np.c_[x, y].T))
    p = np.c_[x, y] @ e
    return la.mean() + cy / 111.195, lo.mean() + cx / (111.195 * c), abs(a), np.ptp(p[:, 1]), np.ptp(p[:, 0]), float(np.degrees(np.arctan2(e[0, 1], e[1, 1])) % 180)


def rows(raw):
    out = []
    for f in orjson.loads(raw).get("features", []):
        r = {k: num(v) for k, v in f["properties"].items()}
        for m, v in f.get("models", {}).items():
            r["p_" + m] = num(v.get("PROB"))
        r["lat"], r["lon"], r["area"], r["length"], r["width"], r["turn"] = shape(f["geometry"])
        out.append(r)
    return out


def day(d, folder):
    o = f"{folder}/{d}.parquet"
    if os.path.exists(o):
        return d, -1
    fs = listing(f"ProbSevere/{d}/")
    if not fs:
        return d, 0
    with ThreadPoolExecutor(8) as ex:
        parts = []
        for (t, up, k), r in zip(fs, ex.map(lambda f: get(f"{BUCKET}/{f[2]}"), fs)):
            try:
                q = rows(r.content)
            except Exception:
                continue
            parts += [{"t": t, "up": up, **x} for x in q] or [{"t": t, "up": up, "ID": -1}]
    x = pd.DataFrame(parts)
    for c in x:
        x[c] = x[c].astype("int64" if c == "t" else "float64" if c == "up" else "int64" if c == "ID" else "float32")
    x.to_parquet(o + ".part", compression="zstd")
    os.rename(o + ".part", o)
    return d, len(x)


def run(days, folder, workers=4):
    os.makedirs(folder, exist_ok=True)
    with Pool(workers) as p:
        for r in p.imap_unordered(_one, [(d, folder) for d in days]):
            print(*r, flush=True)


def _one(a):
    return day(*a)


if __name__ == "__main__":
    folder, a, b = sys.argv[1:4]
    a, b = (dt.date.fromisoformat(x) for x in (a, b))
    run([f"{a + dt.timedelta(days=i):%Y%m%d}" for i in range((b - a).days + 1)], folder)
