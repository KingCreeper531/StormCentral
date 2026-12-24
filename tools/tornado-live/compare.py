"""
A replay against path 1's own rows of that day.  python compare.py <book.jsonl.rows.parquet> <newer-days.parquet> <day>

Same file and same place: how far the first chance, the network's word and the second chance are apart. The table keeps four decimals.
"""
import sys

import numpy as np
import pandas as pd

mine, theirs, day = sys.argv[1:]
a = pd.read_parquet(mine)
b = pd.read_parquet(theirs)
b = b[b.day.astype(str) == day].copy()
b["known"] = (b.known - pd.Timestamp(0, tz="UTC")).dt.total_seconds()
a["known"] = np.ceil(a.up + 30)
b = b[(b.known >= a.known.min()) & (b.known <= a.known.max())]
for q, la, lo in ((a, "_lat", "_lon"), (b, "lat", "lon")):
    q["y"], q["x"] = (q[la].astype(float) * 500).round().astype(int), (q[lo].astype(float) * 500).round().astype(int)
b = b.drop_duplicates(["known", "y", "x"])
m = b.merge(a.drop_duplicates(["known", "y", "x"]), on=["known", "y", "x"], how="left", suffixes=("", "_live"))
print(day, "rows in the table", len(b), "| found by the live run", int(m["first_live"].notna().sum()))
m = m[m["first_live"].notna()]
for c in ("first", "net", "second"):
    x, y = m[c].to_numpy(float), m[c + "_live"].to_numpy(float)
    both = np.isfinite(x) & np.isfinite(y)
    d = np.abs(x - y)[both]
    print(f"  {c}: both have it {both.sum()}, only the table {(np.isfinite(x) & ~np.isfinite(y)).sum()}, only live {(~np.isfinite(x) & np.isfinite(y)).sum()}" + (f"; same to 0.001 {100 * (d <= 0.001).mean():.1f} of 100, middle difference {np.median(d):.4f}, largest {d.max():.3f}" if len(d) else ""))
