"""
ProbSevere's storms of whole days from 12 to 12 UTC → one table a day; the files are thrown away after reading.

  python outlines.py <folder> <list of days> [processes]

Reading is tornado-look/v2/fetch.py's, following is objects.py's. Only 35 minutes before the day and an hour after it are read as
well: what a storm did just before, and where it was when a report came.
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

import reports as R
import fetch as F  # noqa: E402
import probsevere as P  # noqa: E402
import radar  # noqa: E402

O = R.O
BEFORE_S, AFTER_S = 35 * 60, 60 * 60


COPIED_UNTIL = dt.datetime(2023, 3, 22, tzinfo=O.UTC).timestamp()  # older files were copied later, their upload time is lost


def files(day):
    """[(valid time, upload time, key)] of a UTC day. A file that came an hour late counts from then (tornado-proof/prepare.py)."""
    out = []
    for k, up, _ in radar.listing(P.BUCKET, f"ProbSevere/{day:%Y%m%d}/"):
        m = re.search(r"PROBSEVERE_(\d{8}_\d{6})\.json$", k)
        if m:
            t = dt.datetime.strptime(m[1], "%Y%m%d_%H%M%S").replace(tzinfo=O.UTC).timestamp()
            out.append((t, up if t < up < t + (P.REAL_WITHIN if t < COPIED_UNTIL else 86400) else t + P.USUAL_DELAY, k))
    return out


def read(a):
    folder, day = a
    o = f"{folder}/{day}.parquet"
    if os.path.exists(o):
        return day, "there"
    s, b, d = time.time(), O.begins(day), dt.date.fromisoformat(day)
    fs = [f for k in (0, 1) for f in files(d + dt.timedelta(days=k)) if b - BEFORE_S <= f[0] <= b + 86400 + AFTER_S]
    with ThreadPoolExecutor(6) as ex:
        got = list(ex.map(F.one, [(k, t, up) for t, up, k in fs]))
    n = [len(g[2]) for g in got]
    v = np.array([r for g in got for r in g[2]], float).reshape(-1, len(F.NAMES))
    c = {k: pa.array(v[:, i].astype(np.int64 if k == "id" else np.float32)) for i, k in enumerate(F.NAMES)}
    c |= {"t": pa.array(np.repeat([g[0] for g in got], n).astype(np.int64)), "up": pa.array(np.repeat([g[1] for g in got], n).astype(float)), "v3": pa.array(np.repeat([g[4] is True for g in got], n).astype(bool))}
    c["ring"] = pa.array([r for g in got for r in g[3]], pa.list_(pa.int16()))
    bad = sum(not isinstance(g[4], bool) for g in got)
    t = pa.table(c).replace_schema_metadata({b"files": orjson.dumps([[g[0], g[1], m] for g, m in zip(got, n)])})
    pq.write_table(t, o + ".part", compression="zstd")
    os.rename(o + ".part", o)
    return day, len(v), len(fs), bad, round(time.time() - s)


class Day(O.Day):
    """objects.Day from one table instead of two."""

    def __init__(self, folder, day):
        self.day, self.b = day, O.begins(day)
        t = pq.read_table(f"{folder}/{day}.parquet")
        self.files = orjson.loads(t.schema.metadata[b"files"])
        d = t.to_pandas().drop_duplicates(["id", "t"]).sort_values(["id", "t"], kind="stable").reset_index(drop=True)
        self.ring = d.pop("ring").to_list()
        self.d = {c: d[c].to_numpy() for c in d}
        t, i = self.d["t"], self.d["id"]
        new = np.r_[True, (i[1:] != i[:-1]) | (np.diff(t) > O.GAP_S)] if len(t) else np.zeros(0, bool)
        self.first = np.flatnonzero(new)
        self.last = np.r_[self.first[1:], len(t)][: len(self.first)] - 1
        self.track = np.cumsum(new) - 1
        if len(t):
            self.d |= dict(zip(("lat", "lon", "area", "long", "wide", "turn"), O.outlines(self.ring)))
        self.there = sum(self.b <= f[0] < self.b + 86400 for f in self.files) / 720


if __name__ == "__main__":
    folder, days = sys.argv[1], open(sys.argv[2]).read().split()
    os.makedirs(folder, exist_ok=True)
    days = [d for d in days if d in R.free() and not os.path.exists(f"{folder}/{d}.parquet")]
    with Pool(int(sys.argv[3]) if len(sys.argv) > 3 else 2) as p:
        for i, r in enumerate(p.imap_unordered(read, [(folder, d) for d in days])):
            print(i + 1, "/", len(days), *r, flush=True)
