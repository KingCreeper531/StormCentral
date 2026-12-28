"""What another machine needs to read the same: every row of the storms that get a look, with its chance.  python pack.py <rows> <folder of first.py> <days.txt> <out>"""
import os
import sys

import numpy as np
import pandas as pd

import read as X
import which_days as D

if __name__ == "__main__":
    folder, first, listed, out = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    n = 0
    for day in D.may_read(open(listed).read().split()):
        d = pd.read_parquet(f"{folder}/{day}.parquet")
        d["p"] = X.chances(first, day, d)
        d = d[d.groupby("storm").p.transform("max") >= X.LOOK] if len(d) else d
        d[["storm", "t", "lat", "lon", "east", "north", "p"]].reset_index(drop=True).to_parquet(f"{out}/{day}.parquet", compression="zstd")
        n += len(d)
    print(n, "rows")
