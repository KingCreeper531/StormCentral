"""
Path 1's whole tables of the 140 newer days (tornado-tables, storms/whole) → the folders scan.py wants, for one list of days.

  python tables.py <folder with whole2023.parquet …> <list of days> <out>      → <out>/tables/<day>.parquet, <out>/first/all-<day>.npy
"""
import os
import pickle
import sys

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

if __name__ == "__main__":
    src, listed, out = sys.argv[1:]
    days = open(listed).read().split()
    for f in ("tables", "first"):
        os.makedirs(f"{out}/{f}", exist_ok=True)
    n = 0
    for y in sorted({d[:4] for d in days}):
        q = pd.read_parquet(f"{src}/whole{y}.parquet", columns=["day", "_track", "_t", "_up", "_lat", "_lon", "_east", "_north", "long", "first"], filters=[("day", "in", [d for d in days if d[:4] == y])])
        for d, g in q.groupby("day", observed=True):
            g = g.sort_values(["_track", "_up"], kind="stable")
            np.save(f"{out}/first/all-{d}.npy", g["first"].to_numpy(np.float32))
            t = pa.Table.from_pandas(g.drop(columns=["day", "first"]), preserve_index=False)
            pq.write_table(t.replace_schema_metadata({b"hits": pickle.dumps([]), b"there": b"1"}), f"{out}/tables/{d}.parquet")
            n += 1
    print(n, "days of", len(days))
