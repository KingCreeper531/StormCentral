"""
Puts `ready` right in tables fields.py made before 2026-12-24 19:00 UTC, from the bucket's lists alone:  python ready.py <fields> <days.txt>

Until then a file uploaded 30 minutes to a day late counted as if it had come after 2 minutes, and only the newest files of a
row were looked at. The fields themselves don't depend on it. Prints the days that changed; their tables have to be made again.
"""
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

import fields as F


def known(day):
    """Time of a step → when everything up to it was uploaded."""
    out, latest = {}, 0
    for t, files in F.Day(day).steps():
        if files["ll"] and files["ref"]:
            out[int(t)] = latest = max(latest, *(x[1] for x in files.values() if x))
    return out


def one(a):
    folder, day = a
    f = f"{folder}/{day}.parquet"
    t = pq.read_table(f)
    if not t.num_rows:
        return day, 0, 0.0
    k = known(day)
    was, new = t.column("ready").to_numpy().astype(float), np.array([k[int(x)] for x in t.column("t").to_numpy()], float)
    if (was != new).any():
        t = t.set_column(t.schema.get_field_index("ready"), "ready", pa.array(new))
        pq.write_table(t, f + ".part", compression="zstd")
        os.rename(f + ".part", f)
    return day, int((was != new).sum()), round(float((new - was).max()) / 60, 1), round(float((was - new).max()) / 60, 1), len(was)


if __name__ == "__main__":
    folder, days = sys.argv[1], open(sys.argv[2]).read().split()
    with ThreadPoolExecutor(4) as ex:
        for r in ex.map(one, [(folder, d) for d in days]):
            if r[1]:
                print(*r, flush=True)
