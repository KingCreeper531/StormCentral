"""
NOAA's ProbSevere files, one UTC day after the other → one small table a day. The files are thrown away after reading.

  python fetch.py <folder> <list of days> [processes]      days as 2021-05-17, one a line; done days are skipped

Numbers stay as NOAA gives them (what's missing becomes NaN). The outline is kept in hundredths of a degree.
"""
import datetime as dt
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import orjson
import pyarrow as pa
import pyarrow.parquet as pq

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tornado-proof"))
import radar  # noqa: E402
from prepare import probsevere_files as files  # noqa: E402  a late file counts when it came
from probsevere import BUCKET  # noqa: E402

# Column → names in the file. VIL_DENSITY (g/m³) and VIL (g/m²) are different things and stay apart.
NUMBERS = {
    "mucape": "MUCAPE", "mlcape": "MLCAPE", "mlcin": "MLCIN", "ebshear": "EBSHEAR", "srh01": "SRH01KM", "wind13": "MEANWIND_1-3kmAGL",
    "mesh": "MESH", "vild": "VIL_DENSITY", "vil": "VIL", "flash": "FLASH_RATE", "flashd": "FLASH_DENSITY", "lja": "LJA",
    "maxll": "MAXLLAZ", "p98ll": "P98LLAZ", "p98ml": "P98MLAZ", "pwat": "PWAT", "wb0": "WETBULB_0C_HGT", "cape1030": "CAPE_M10M30",
    "size": "SIZE", "east": "MOTION_EAST", "south": "MOTION_SOUTH", "id": "ID",
    "srw02": "SRW02KM", "srw46": "SRW46KM", "lcl": "LCL", "lllr": "LLLR", "mllr": "MLLR", "dcape": "DCAPE", "comp": "COMPREF", "ref20": "REF20", "ref10": "REF10",
    "h50": "H50_Above_0C", "et50": "EchoTop_50", "fed": "MaxFED", "icp": "ICP", "mlat": "MLAT", "mlon": "MLON",
}  # fmt: skip
CHANCES = {"ptor": "probtor", "phail": "probhail", "pwind": "probwind", "psev": "probsevere"}


def number(x):
    try:
        v = float(x)
    except (TypeError, ValueError):
        return np.nan
    return np.nan if v <= -999 else v


def growth(x, t):
    """"1926Z 2.6%/min (moderate)" → 2.6 and how many minutes ago."""
    m = re.match(r"(\d\d)(\d\d)Z\s+([\d.]+)", x) if isinstance(x, str) else None
    if not m:
        return np.nan, np.nan
    s = dt.datetime.fromtimestamp(t, dt.timezone.utc)
    return float(m[3]), (s.hour * 60 + s.minute - int(m[1]) * 60 - int(m[2])) % 1440


def beam(x):
    """Middle height of the beam in km: "4.66 kft / 1.42 km" or, since 2025, only the kft."""
    if not isinstance(x, str):
        return np.nan
    m = re.search(r"([\d.]+) km", x)
    return float(m[1]) if m else number(x) * 0.3048


def ring(g):
    r = g["coordinates"][0] if g["type"] == "Polygon" else max((x[0] for x in g["coordinates"]), key=len)
    return np.asarray(r, float)[:, :2]


def parse(raw, t, up):
    d = orjson.loads(raw)
    rows, rings = [], []
    for f in d["features"]:
        p, m = f["properties"], f["models"]
        rows.append([number(p.get(k)) for k in NUMBERS.values()] + [number(m[k]["PROB"]) for k in CHANCES.values()] + [*growth(p.get("MAXRC_EMISS"), t), beam(p.get("AVG_BEAM_HGT"))])
        rings.append(np.rint(ring(f["geometry"]) * 100).astype(np.int16).ravel())
    return rows, rings, "3" in d.get("product", "")


NAMES = [*NUMBERS, *CHANCES, "growth", "growth_age", "beam"]


def one(a):
    k, t, up = a
    for n in range(3):
        try:
            r = radar.get(f"{BUCKET}/{k}")
            return (t, up, *parse(r.content, t, up)) if r else (t, up, [], [], None)
        except Exception as e:  # a broken file mustn't stop the rest
            why = e
    return t, up, [], [], f"{type(why).__name__}: {why}"[:100]


def day(a):
    folder, d = a
    o = f"{folder}/{d}.parquet"
    if os.path.exists(o):
        return d, 0, 0
    a = time.time()
    fs = files(dt.date.fromisoformat(d))
    with ThreadPoolExecutor(10) as ex:
        got = list(ex.map(one, [(k, t, up) for t, up, k in fs]))
    n = [len(g[2]) for g in got]
    data = np.array([r for g in got for r in g[2]], float).reshape(-1, len(NAMES))
    cols = {c: pa.array(data[:, i].astype(np.int64 if c == "id" else np.float32)) for i, c in enumerate(NAMES)}
    cols["t"] = pa.array(np.repeat([g[0] for g in got], n).astype(np.int64))
    cols["up"] = pa.array(np.repeat([g[1] for g in got], n).astype(np.float64))
    cols["v3"] = pa.array(np.repeat([g[4] is True for g in got], n).astype(bool))
    cols["ring"] = pa.array([r for g in got for r in g[3]], pa.list_(pa.int16()))
    bad = [[g[0], g[4]] for g in got if isinstance(g[4], str) or g[4] is None]
    # Every file's time and upload, so that gaps can be told from quiet weather.
    meta = {b"files": orjson.dumps([[g[0], g[1], m] for g, m in zip(got, n)]), b"bad": orjson.dumps(bad)}
    t = pa.table(cols).replace_schema_metadata(meta)
    pq.write_table(t, o + ".part", compression="zstd")
    os.rename(o + ".part", o)
    return d, len(data), time.time() - a


if __name__ == "__main__":
    folder, days = sys.argv[1], open(sys.argv[2]).read().split()
    os.makedirs(folder, exist_ok=True)
    days = [d for d in days if not os.path.exists(f"{folder}/{d}.parquet")]
    with Pool(int(sys.argv[3]) if len(sys.argv) > 3 else 6) as p:
        for i, r in enumerate(p.imap_unordered(day, [(folder, d) for d in days])):
            print(i + 1, "/", len(days), *r, flush=True)
