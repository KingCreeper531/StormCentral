"""The blind reading of the closed days' lines: numbers mixed (seed 6), nothing else on the sheets. python closed_eye.py draw|read <work folder>"""
import json
import os
import random
import sys

import pandas as pd

from sets import sets

what, w = sys.argv[1:]
if what == "draw":
    n = [r["n"] for r, *_ in sets(f"{w}/sets")[0]]
    random.Random(6).shuffle(n)
    os.makedirs(f"{w}/eye/in")
    json.dump(n, open(f"{w}/eye/key.json", "w"))
    for k, m in enumerate(n):
        json.dump(dict(n=k, line=True), open(f"{w}/eye/in/{k:04d}.json", "w"))
        os.symlink(os.path.abspath(f"{w}/lines/{m:04d}.npz"), f"{w}/eye/in/{k:04d}.npz")
else:
    n = json.load(open(f"{w}/eye/key.json"))
    a, b = (pd.read_csv(f"{w}/eye/{c}.csv").set_index("k").eye.str.strip().reindex(range(len(n))) for c in "AB")
    assert a.notna().all() and b.notna().all()
    print("line or not, alike:", round(((a == "line") == (b == "line")).mean(), 3))
    pd.DataFrame(dict(n=n, one=a, two=b, eye=["line" if x == y == "line" else "no" for x, y in zip(a, b)])).sort_values("n").to_csv(f"{w}/eye.csv", index=False)
