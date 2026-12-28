"""
Two runs of the same days, row for row.   python compare.py <rows.csv> <rows.csv> [how far the scores may be apart, 0.000002]

A row belongs to a row with the same id and time; one that only one side has is told, with its score. Exit code 1 if anything differs.
"""
import sys

import pandas as pd

a, b = (pd.read_csv(f, dtype={"day": str, "id": str}, keep_default_na=False) for f in sys.argv[1:3])
far, bad = float(sys.argv[3]) if len(sys.argv) > 3 else 2e-6, 0
for d in sorted({*a.day, *b.day}):
    q = a[a.day == d].merge(b[b.day == d], on=["id", "t"], how="outer", indicator=True)
    k = q[q._merge == "both"]
    one = q[q._merge != "both"]
    off = {c: float((k[c + "_x"] - k[c + "_y"]).abs().max()) if len(k) else 0.0 for c in ("lat", "lon", "east", "north", "score")}
    same = not len(one) and off["score"] <= far and max(off[c] for c in ("lat", "lon")) < 2e-4 and max(off["east"], off["north"]) < 0.02
    bad += not same
    print(d, len(k), "rows on both sides, farthest apart", {c: round(v, 7) for c, v in off.items()}, "" if same else f"DIFFERENT: {len(one)} on one side only, highest {max(one.score_x.max(), one.score_y.max()) if len(one) else 0:.4f}")
sys.exit(int(bad > 0))
