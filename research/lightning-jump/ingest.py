"""One day (12 to 12 UTC): NOAA's storm objects (ProbSevere) and the satellite's flashes, small enough to keep.

data/obj/DAY.parquet    every storm object of every file: outline, rotation, ProbTor, ground-network lightning
data/glm/DAY.parquet    every flash over the lower 48, for the hours around storms with some rotation
At most four downloads at a time in total: run it once, not side by side.
"""
import datetime as dt
import json
import os
import re
import sys
import threading
import time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

import numpy as np
import pandas as pd
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
UTC = dt.timezone.utc
MRMS = "https://noaa-mrms-pds.s3.amazonaws.com"
# GOES-19 took over as GOES-East on 2025-04-07.
EAST19 = dt.datetime(2025, 4, 7, 15, tzinfo=UTC).timestamp()
LOOSE = 0.008  # 1/s, largest low-level shear: hours without any such storm are not downloaded
KEEP = {"MAXLLAZ": "maxll", "P98LLAZ": "p98ll", "P98MLAZ": "p98ml", "FLASH_RATE": "eni", "FLASH_DENSITY": "eni_dens", "LJA": "lja",
        "SIZE": "size", "MESH": "mesh", "MUCAPE": "mucape", "MLCAPE": "mlcape", "EBSHEAR": "shear", "SRH01KM": "srh", "PS": "ps",
        "MOTION_EAST": "ue", "MOTION_SOUTH": "vs", "ID": "id", "MaxFED": "maxfed", "AccumFCD": "accumfcd"}
_L = threading.local()


def get(url):
    if not hasattr(_L, "s"):
        _L.s = requests.Session()
    for i in range(6):
        try:
            r = _L.s.get(url, timeout=60)
            if r.status_code == 404:
                return None
            r.raise_for_status()
            return r.content
        except requests.RequestException:
            if i == 5:
                raise
            time.sleep(2**i)


def listing(bucket, prefix):
    out, tok = [], ""
    while True:
        x = get(f"{bucket}/?list-type=2&prefix={prefix}" + (f"&continuation-token={requests.utils.quote(tok, safe='')}" if tok else "")).decode()
        out += re.findall(r"<Key>([^<]*)</Key>", x)
        m = re.search(r"<NextContinuationToken>([^<]*)<", x)
        if not m:
            return out
        tok = m[1]


def num(x):
    m = re.match(r"\s*-?\d+\.?\d*(e-?\d+)?", str(x))
    return float(m[0]) if m else np.nan


def objects(job):
    t, raw = job
    import orjson

    d = orjson.loads(raw)
    out = []
    v3 = "3" in str(d.get("product"))
    for f in d["features"]:
        p, g = f["properties"], f["geometry"]
        ring = g["coordinates"][0] if g["type"] == "Polygon" else max((x[0] for x in g["coordinates"]), key=len)
        r = {b: num(p.get(a)) for a, b in KEEP.items()}
        km = re.search(r"([\d.]+) km", str(f["models"]["probtor"]))
        r |= {"t": t, "v3": v3, "probtor": num(f["models"]["probtor"]["PROB"]), "beam": float(km[1]) if km else np.nan,
              "x": np.array([c[0] for c in ring], "f4"), "y": np.array([c[1] for c in ring], "f4")}
        out.append(r)
    return out


def flashes(raw):
    """The reason, as text, if the file can't be read or carries no time: it then counts as missing."""
    try:
        return read(raw)
    except (OSError, ValueError, RuntimeError) as e:
        return str(e)


def read(raw):
    import netCDF4

    d = netCDF4.Dataset("x", memory=raw)
    v = d.variables
    la, lo = np.asarray(v["flash_lat"][:], float), np.asarray(v["flash_lon"][:], float)
    o = v["flash_time_offset_of_first_event"]
    base = dt.datetime.strptime(o.units[14:33], "%Y-%m-%d %H:%M:%S").replace(tzinfo=UTC).timestamp()
    k = (la > 23) & (la < 51) & (lo > -127) & (lo < -64)
    m = lambda n: np.ma.filled(np.ma.asarray(v[n][:]).astype(float), np.nan)[k]
    return base + m("flash_time_offset_of_first_event"), la[k], lo[k], m("flash_area") / 1e6, m("flash_energy") * 1e15, m("flash_quality_flag")


def day(name, net, cpu):
    os.makedirs(f"{HERE}/data/obj", exist_ok=True)
    os.makedirs(f"{HERE}/data/glm", exist_ok=True)
    a, b = f"{HERE}/data/obj/{name}.parquet", f"{HERE}/data/glm/{name}.parquet"
    if os.path.exists(b):
        return None
    t0 = dt.datetime.strptime(name, "%Y-%m-%d").replace(tzinfo=UTC).timestamp() + 43200
    lo, hi = t0 - 5400, t0 + 86400 + 3600
    ks = []
    for q in (0, 1):
        for k in listing(MRMS, f"ProbSevere/{dt.datetime.fromtimestamp(t0 + q * 86400 - 43200, UTC):%Y%m%d}/"):
            m = re.search(r"PROBSEVERE_(\d{8}_\d{6})\.json$", k)
            if m:
                t = dt.datetime.strptime(m[1], "%Y%m%d_%H%M%S").replace(tzinfo=UTC).timestamp()
                if lo <= t <= hi:
                    ks.append((t, k))
    rows, bad = [], 0
    for i in range(0, len(ks), 60):
        got = list(net.map(lambda k: (k[0], get(f"{MRMS}/{k[1]}")), ks[i : i + 60]))
        for f in [cpu.submit(objects, g) for g in got if g[1]]:
            try:
                rows += f.result()
            except Exception:
                bad += 1
    if not rows:
        rows = [{"t": t0, "id": -1, "maxll": np.nan, "x": np.zeros(0, "f4"), "y": np.zeros(0, "f4")}]
    o = pd.DataFrame(rows)
    o.to_parquet(a, compression="zstd")
    hours = {int(h) + j for h in np.unique(o.t[o.maxll >= LOOSE] // 3600) for j in (-1, 0, 1)}
    hours = sorted(h for h in hours if lo - 3600 < h * 3600 < hi)
    parts, missing, nfiles = [], 0, 0
    for h in hours:
        w = dt.datetime.fromtimestamp(h * 3600, UTC)
        sat = 19 if h * 3600 >= EAST19 - 3599 else 16
        gk = listing(f"https://noaa-goes{sat}.s3.amazonaws.com", f"GLM-L2-LCFA/{w:%Y/%j/%H}/")
        # One file per start time (a few are there twice).
        gk = list({re.search(r"_s(\d+)_", k)[1]: k for k in gk}.values())
        nfiles += len(gk)
        missing += max(0, 180 - len(gk))
        got = net.map(lambda k: get(f"https://noaa-goes{sat}.s3.amazonaws.com/{k}"), gk)
        for k, x in [(k, cpu.submit(flashes, g)) for k, g in zip(gk, got) if g]:
            r = x.result()
            if isinstance(r, str):
                missing += 1
                with open(f"{HERE}/data/unreadable.txt", "a") as u:
                    u.write(f"{k}\t{r}\n")
            else:
                parts.append(r)
    c = [np.concatenate(x) for x in zip(*parts)] if parts else [np.zeros(0)] * 6
    f = pd.DataFrame({"t": c[0], "lat": c[1].astype("f4"), "lon": c[2].astype("f4"), "area": c[3].astype("f4"), "fj": c[4].astype("f4"), "q": np.nan_to_num(c[5], nan=-1).astype("i1")}).sort_values("t")
    f.to_parquet(b + ".part", compression="zstd")
    os.rename(b + ".part", b)
    return {"day": name, "ps_files": len(ks), "ps_bad": bad, "objects": len(o), "glm_hours": len(hours), "glm_files": nfiles, "glm_missing": missing, "flashes": len(f)}


if __name__ == "__main__":
    # ingest.py open|closed: the days in an order that mixes the strata, so a stop halfway stays balanced.
    part = sys.argv[1]
    ds = sorted((d for d in json.load(open(f"{HERE}/days.json"))["days"] if d["part"] == part), key=lambda d: (d["order"], d["stratum"]))
    log = f"{HERE}/data/log-{part}.jsonl"
    with ThreadPoolExecutor(4) as net, ProcessPoolExecutor(3) as cpu:
        for d in ds:
            s = time.time()
            r = day(d["day"], net, cpu)
            if r:
                if part == "closed":  # only how many files came and how many are missing
                    r = {k: r[k] for k in ("day", "ps_files", "ps_bad", "glm_files", "glm_missing")}
                r["sec"] = round(time.time() - s)
                with open(log, "a") as f:
                    f.write(json.dumps(r) + "\n")
                print(r, flush=True)
