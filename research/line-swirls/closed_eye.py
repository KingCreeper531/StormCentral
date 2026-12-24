"""The blind reading of the closed days' lines: numbers mixed (seed 6), nothing else on the sheets. python closed_eye.py draw|read|look <work folder>"""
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
elif what == "look":
    # Every real swirl, read by two blind readers: number → set and place. Stops if one is missing.
    k = pd.DataFrame(json.load(open(f"{w}/look/key.json")))
    for c, name in (("A", "one"), ("B", "two")):
        s = pd.read_csv(f"{w}/look/{c}.csv")
        assert sorted(s.k) == list(range(len(k))), f"reader {c}: not every number once"
        k[name] = s.set_index("k").say.str.strip().reindex(range(len(k))).to_numpy()
        assert k[name].isin(["swirl", "shearline", "false", "unsure"]).all()
    k[["n", "i", "one", "two"]].sort_values(["n", "i"]).to_csv(f"{w}/read.csv", index=False)
    print(len(k), "swirls read twice")
else:
    n = json.load(open(f"{w}/eye/key.json"))
    a, b = (pd.read_csv(f"{w}/eye/{c}.csv").set_index("k").eye.str.strip().reindex(range(len(n))) for c in "AB")
    assert a.notna().all() and b.notna().all()
    print("line or not, alike:", round(((a == "line") == (b == "line")).mean(), 3))
    pd.DataFrame(dict(n=n, one=a, two=b, eye=["line" if x == y == "line" else "no" for x, y in zip(a, b)])).sort_values("n").to_csv(f"{w}/eye.csv", index=False)
