"""
Joins the column's places to NOAA's storms at every quarter hour, and says what each storm did 15 and 30 minutes before and after.

  python get.py <repository> <days.txt> <out folder> [processes]

Writes <out>/<day>.parquet. Of the places' tables only the columns named in PLACE are read: the others know tornadoes.
"""
import datetime as dt
import io
import os
import re
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import orjson
import pandas as pd
import requests
import shapely

BUCKET = "https://noaa-mrms-pds.s3.amazonaws.com"
PLACE = ["row", "time", "lat", "lon", "east", "north", "radar_km"]
KM, STEP = 111.195, 900
UTC = dt.timezone.utc
own = threading.local()
git = lambda repo, path: subprocess.run(["git", "-C", repo, "show", f"origin/tornado-tables:{path}"], capture_output=True, check=True).stdout


def get(url):
    if not hasattr(own, "s"):
        own.s = requests.Session()
    for k in range(5):
        try:
            r = own.s.get(url, timeout=60)
            if r.status_code == 200:
                return r.content
            if r.status_code == 404:
                return None
        except requests.RequestException:
            pass
        time.sleep(1 + k)
    raise RuntimeError(f"gave up on {url}")


def listing(day):
    out, token = {}, ""
    while True:
        x = get(f"{BUCKET}/?list-type=2&prefix=ProbSevere/{day:%Y%m%d}/{token}").decode()
        for key in re.findall(r"<Key>([^<]+)</Key>", x):
            m = re.search(r"_(\d{8})_(\d{6})\.json$", key)
            if m:
                out[dt.datetime.strptime(m[1] + m[2], "%Y%m%d%H%M%S").replace(tzinfo=UTC).timestamp()] = key
        t = re.search(r"<NextContinuationToken>([^<]+)<", x)
        if not t:
            return out
        token = "&continuation-token=" + requests.utils.quote(t[1], safe="")


def number(p, name):
    try:
        v = float(p.get(name))
    except (TypeError, ValueError):
        return np.nan
    return np.nan if v <= -999 else v


def storms(raw):
    """One ProbSevere file: numbers of every outline, and the outlines."""
    rows, shapes = [], []
    for f in orjson.loads(raw)["features"]:
        p, g = f["properties"], f["geometry"]
        ring = g["coordinates"][0] if g["type"] == "Polygon" else g["coordinates"][0][0]
        s = shapely.make_valid(shapely.Polygon(ring))
        rows.append((str(p["ID"]), s.centroid.y, s.centroid.x, number(p, "MESH"), number(p, "VIL_DENSITY"), number(p, "SIZE"), number(p, "MOTION_EAST"), -number(p, "MOTION_SOUTH")))
        shapes.append(s)
    return pd.DataFrame(rows, columns=["id", "lat", "lon", "mesh", "vild", "size", "east", "north"]), np.array(shapes, object)


def inside(q, shapes, lat, lon):
    """The outline a place lies in; the smallest if several; -1 if none."""
    k = np.flatnonzero(shapely.contains_xy(shapes, lon, lat)) if len(shapes) else []
    return int(min(k, key=lambda i: q["size"].iloc[i])) if len(k) else -1


def at(q, shapes, id_, lat, lon):
    """(hail index, liquid water, how it was found) of the same storm in another file."""
    k = np.flatnonzero(q.id.to_numpy() == id_)
    how = "number"
    if not len(k):
        i = inside(q, shapes, lat, lon)
        k, how = ([i], "place") if i >= 0 else ([], "gone")
    return (q.mesh.iloc[k[0]], q.vild.iloc[k[0]], how) if len(k) else (np.nan, np.nan, how)


def day_table(repo, day, pool):
    col = pd.read_parquet(io.BytesIO(git(repo, f"updraft/{day}.parquet")))
    pl = pd.read_parquet(io.BytesIO(git(repo, f"open-days/places-{day[:4]}.parquet")), columns=PLACE, filters=[("day", "==", day)])
    p = pl.merge(col, on="row", validate="one_to_one").dropna(subset=["lat", "lon"])
    if len(p) != len(col):
        raise RuntimeError(f"{day}: {len(col)} columns, {len(p)} places")
    p["q"] = np.ceil(p.time / STEP) * STEP
    p = p[p.q - p.time <= 300]
    begin = dt.datetime.fromisoformat(day).replace(tzinfo=UTC)
    files = listing(begin) | listing(begin + dt.timedelta(1)) | listing(begin + dt.timedelta(2))
    have = np.array(sorted(files))

    def near(t):
        i = np.abs(have - t).argmin() if len(have) else -1
        return have[i] if i >= 0 and abs(have[i] - t) <= 90 else None

    now = sorted(p.q.unique())
    want = sorted({f for t in now for k in (-2, -1, 0, 1, 2) if (f := near(t + k * STEP)) is not None})
    got = {}

    def load(f):
        raw = get(f"{BUCKET}/{files[f]}")
        try:
            return f, storms(raw)
        except Exception:  # an unreadable file is a missing one
            return f, None

    out, at_file = [], 0
    for t in now:
        need = {k: near(t + k * STEP) for k in (-2, -1, 0, 1, 2)}
        todo = [f for f in dict.fromkeys(need.values()) if f is not None and f not in got]
        if todo and at_file < len(want):  # some ahead, so that four at a time are busy
            i = want.index(max(todo))
            todo = [f for f in want[: i + 8] if f not in got and f >= min(v for v in need.values() if v is not None)]
        got |= dict(pool.map(load, todo))
        for f in [f for f in got if f < t - 2 * STEP - 120]:
            del got[f]
        f = {k: got.get(v) for k, v in need.items()}
        if f[0] is None:
            continue
        q, shapes = f[0]
        if not len(q):
            continue
        g = p[p.q == t]
        back = (t - g.time.to_numpy()) / 1000
        e, n = np.nan_to_num(g.east.to_numpy(float)), np.nan_to_num(g.north.to_numpy(float))
        la = g.lat.to_numpy(float) + n * back / KM
        lo = g.lon.to_numpy(float) + e * back / (KM * np.cos(np.radians(la)))
        whose = []
        for a, o in zip(la, lo):
            i = inside(q, shapes, a, o)
            if i < 0:
                d = shapely.distance(shapes, shapely.Point(o, a))  # degrees, only to find the nearest few
                near_ = np.argsort(d)[:5]
                km = [_km(shapes[j], a, o) for j in near_]
                i = int(near_[np.argmin(km)]) if min(km) <= 10 else -1
            whose.append(i)
        g = g.assign(whose=whose)
        for i, s in g[g.whose >= 0].groupby("whose"):
            c = s.sort_values("column", ascending=False, na_position="last").iloc[0]
            x = q.iloc[i]
            r = {"day": day, "t": t, "id": x.id, "lat": x.lat, "lon": x.lon, "km": float(s.radar_km.min()), "places": len(s), "column": c.column, "column_old": c.column_old, "height": c.height, "mesh": x.mesh, "vild": x.vild, "size": x["size"]}
            for k in (-2, -1, 1, 2):
                name = f"{'before' if k < 0 else 'after'}{abs(k) * 15}"
                if f[k] is None:
                    r |= {f"mesh_{name}": np.nan, f"vild_{name}": np.nan, f"how_{name}": "no file"}
                    continue
                sec = k * STEP / 1000
                ea, no = np.nan_to_num(x.east), np.nan_to_num(x.north)
                a = x.lat + no * sec / KM
                m, v, how = at(*f[k], x.id, a, x.lon + ea * sec / (KM * np.cos(np.radians(a))))
                r |= {f"mesh_{name}": m, f"vild_{name}": v, f"how_{name}": how}
            out.append(r)
    return pd.DataFrame(out)


def _km(shape, lat, lon):
    c = np.cos(np.radians(lat))
    s = shapely.transform(shape, lambda z: (z - [lon, lat]) * [KM * c, KM])
    return shapely.distance(s, shapely.Point(0, 0))


if __name__ == "__main__":
    repo, listed, out, *n = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    # At most four downloads at a time in all (RULES.md 6).
    n = int(n[0]) if n else 1

    def run(days):
        with ThreadPoolExecutor(4 // n) as pool:
            for d in days:
                o = f"{out}/{d}.parquet"
                if os.path.exists(o):
                    continue
                s = time.time()
                try:
                    q = day_table(repo, d, pool)
                except subprocess.CalledProcessError:
                    print(d, "no column yet", flush=True)
                    continue
                q.to_parquet(o + ".part")
                os.rename(o + ".part", o)
                print(d, len(q), "storms at quarter hours", round(time.time() - s), "s", flush=True)

    ds = open(listed).read().split()
    if n == 1:
        run(ds)
    else:
        from multiprocessing import Process

        ps = [Process(target=run, args=(ds[i::n],)) for i in range(n)]
        [x.start() for x in ps]
        [x.join() for x in ps]
