"""
Packs what run.py has written into parts for the branch torp-rebuild-data, or unpacks them again as one folder that learn.py reads.

  python pack.py <run folder> <out folder> <name> <volumes in all>   one part for every 100 finished pieces, only the inputs in use, numbers rounded by at most 0.05 of 100
  python pack.py unpack <folder with the parts> <name> <run folder>
"""
import glob
import os
import sys

import numpy as np
import pandas as pd

from recipe import NAMES, TABLE2
from run import SIZE

EACH = 100
KEEP = [n for n in NAMES if n in set(TABLE2) | {"RHO_val_p75", "REF_val_med"}]


def pack(run, out, name, volumes):
    pieces = -(-volumes // SIZE)
    for k, a in enumerate(range(0, pieces, EACH)):
        f, n = f"{out}/{name}-{k:02d}.parquet", range(a, min(a + EACH, pieces))
        if os.path.exists(f) or not all(os.path.exists(f"{run}/{i:05d}.csv") for i in n):
            continue
        d = pd.concat([pd.read_parquet(p) for i in n if os.path.exists(p := f"{run}/{i:05d}.parquet")], ignore_index=True)
        for c in KEEP:
            m, e = np.frexp(d[c].to_numpy(np.float32))
            d[c] = np.ldexp(np.round(m * 2048) / 2048, e).astype(np.float32)
        for c in ("away", "shear"):
            d[c] = d[c].astype(np.float32)
        d = d[[c for c in d.columns if c not in NAMES or c in KEEP]]
        pd.concat([pd.read_csv(f"{run}/{i:05d}.csv") for i in n]).to_csv(f"{out}/{name}-{k:02d}.csv.gz", index=False)
        d.to_parquet(f + ".tmp", compression="zstd", compression_level=12, use_dictionary=["key"], use_byte_stream_split=KEEP)
        os.replace(f + ".tmp", f)


if __name__ == "__main__":
    if sys.argv[1] == "unpack":
        _, _, src, name, run = sys.argv
        os.makedirs(run, exist_ok=True)
        for f in sorted(glob.glob(f"{src}/{name}-*.parquet")):
            b = os.path.basename(f)[:-8]
            pd.read_parquet(f).to_parquet(f"{run}/{b}.parquet")
            pd.read_csv(f[:-8] + ".csv.gz").to_csv(f"{run}/{b}.csv", index=False)
    else:
        pack(*sys.argv[1:4], int(sys.argv[4]))
