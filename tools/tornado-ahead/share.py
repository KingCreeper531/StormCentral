"""
What share of the ordinary storms' half hours was taken for learning, above and below a first chance of 0.05 (pick.py takes them unevenly)?

  python share.py <learning folder>      → share.json there: [below, above]
"""
import json
import sys

import numpy as np
import pandas as pd

import base as B

if __name__ == "__main__":
    f = sys.argv[1]
    m = pd.read_parquet(f"{f}/moments.parquet")
    d = B.labelled(B.table("older-days.parquet", open(f"{B.DATA}/older-days.txt").read().split(), []))
    d = d[(d["first"] >= 0.02)].assign(half=lambda q: q.t // 1800)
    o, out = d[d.y == 0], []
    for name, k in (("below 0.05", lambda q: q["first"] < 0.05), ("0.05 and more", lambda q: q["first"] >= 0.05)):
        a, b = int((k(m) & (m.y == 0)).sum()), len(o[k(o)].drop_duplicates(["day", "storm", "half"]))
        out.append(a / b)
        print(f"{name}: {a} of {b} taken, {100 * a / b:.1f} of 100")
    json.dump(out, open(f"{f}/share.json", "w"))
    cut = pd.cut(d["first"], [0.02, 0.03, 0.05, 0.1, 0.2, 0.4, 1])
    print("of 100 rows with a tornado to come, by first chance (rows with one down left out):")
    print((100 * d[d.y >= 0].assign(c=cut, one=d.y == 1).groupby("c", observed=True).one.mean()).round(1).to_string())
