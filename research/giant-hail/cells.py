"""
NOAA's list of storm cells of every radar (hail index, NCEI): one file per wanted day.

  python cells.py open|closed
"""
import os
import sys
from multiprocessing import Pool

import pandas as pd
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.csv as csv

from where import HERE, RAW, WORK

NAMES = ["time", "lon", "lat", "radar", "id", "nm", "azimuth", "sevprob", "prob", "mesh"]


def year(a):
    y, days = a
    p = csv.open_csv(f"{RAW}/swdi/hail-{y}.csv.gz", csv.ReadOptions(column_names=NAMES, skip_rows=3, block_size=1 << 24), csv.ParseOptions(invalid_row_handler=lambda r: "skip"), csv.ConvertOptions(column_types={"time": pa.string(), "id": pa.string()}))
    # A day runs from 12 to 12 UTC, with three hours before for the tracks.
    hours = {}
    for d in days:
        for h in range(9, 37):
            hours.setdefault((pd.Timestamp(d) + pd.Timedelta(hours=h)).strftime("%Y%m%d%H"), []).append(d)
    want, got = pa.array(sorted(hours)), []
    for b in p:
        k = pc.utf8_slice_codeunits(b["time"], 0, 10)
        got.append(b.filter(pc.is_in(k, value_set=want)))
    t = pa.Table.from_batches(got).to_pandas()
    t["h"] = t.time.str[:10]
    t["t"] = (pd.to_datetime(t.time, format="%Y%m%d%H%M%S") - pd.Timestamp(0)).dt.total_seconds()
    t["km"] = t.nm * 1.852
    for d in days:
        hs = [h for h, v in hours.items() if d in v]
        t[t.h.isin(hs)][["t", "lon", "lat", "radar", "id", "km", "sevprob", "mesh"]].reset_index(drop=True).to_parquet(f"{WORK}/cells/{d}.parquet")
    return y, len(t)


if __name__ == "__main__":
    os.makedirs(f"{WORK}/cells", exist_ok=True)
    days = [d for d in open(f"{HERE}/{sys.argv[1]}-spells.txt").read().split() if not os.path.exists(f"{WORK}/cells/{d}.parquet")]
    ys = {}
    for d in days:
        ys.setdefault(int(d[:4]), []).append(d)
    with Pool(3) as p:
        for r in p.imap_unordered(year, ys.items()):
            print(*r, flush=True)
