"""
Takes in days that day.py read and fills in the truth:  python take.py <folder of the .tar files> <work>

<work> is the folder with events/, fields/, tables/ and env/. Only whole days are taken, a day that is there already stays.
"""
import glob
import os
import sys
import tarfile

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

import day as Y
import places as P


def truth(work, day, file):
    """`_y` and `_lead`, as places.py has them."""
    t = pq.read_table(file)
    b = P.O.begins(day)
    near = [x for x in P.O.tornadoes(work) if abs(x["t0"] - b - 43200) < 43200 + 7200]
    y, lead = P.right(near, *(t.column(c).to_numpy() for c in ("_seen", "_lat", "_lon", "_east", "_north")))
    for c, v in (("_y", y), ("_lead", lead)):
        k = t.schema.get_field_index(c)
        t = t.set_column(k, t.schema.field(k), pa.array(v, t.schema.field(k).type))
    pq.write_table(t, file, compression="zstd")
    return len(y), int(y.sum())


if __name__ == "__main__":
    work, never = sys.argv[2], set(Y.words("closed-days.txt"))
    for tar in sorted(glob.glob(f"{sys.argv[1]}/*.tar")):
        day = os.path.basename(tar)[:10]
        if day in never or os.path.exists(f"{work}/fields/{day}.parquet"):
            continue
        with tarfile.open(tar) as t:
            got = {k: t.extractfile(f"{day}/{k}.parquet").read() for k in Y.PARTS}
        for k in ("pictures", "table", "env", "fields"):  # the fields last: their being there says the day is whole
            f = f"{work}/{Y.PARTS[k].format(day)}"
            open(f + ".part", "wb").write(got[k])
            if k == "table":
                n = truth(work, day, f + ".part")
            os.rename(f + ".part", f)
        print(day, *n, flush=True)
