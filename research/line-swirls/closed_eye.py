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
    # Real or false, 30 tornado swirls and 30 others: more than 1 in 5 false in one group and not in the other, or in both, and no yes is given.
    k = pd.DataFrame(json.load(open(f"{w}/look/key.json")))
    for c in "AB":
        s = pd.read_csv(f"{w}/look/{c}.csv").set_index("k").say.str.strip().reindex(range(len(k)))
        assert s.notna().all()
        f = [100 * (s[k.tor.to_numpy() == t] == "false").mean() for t in (True, False)]
        print(f"reader {c}: false among tornado swirls {f[0]:.0f}%, among others {f[1]:.0f}%", "-> NO YES CAN BE GIVEN" if max(f) > 20 else "")
else:
    n = json.load(open(f"{w}/eye/key.json"))
    a, b = (pd.read_csv(f"{w}/eye/{c}.csv").set_index("k").eye.str.strip().reindex(range(len(n))) for c in "AB")
    assert a.notna().all() and b.notna().all()
    print("line or not, alike:", round(((a == "line") == (b == "line")).mean(), 3))
    pd.DataFrame(dict(n=n, one=a, two=b, eye=["line" if x == y == "line" else "no" for x, y in zip(a, b)])).sort_values("n").to_csv(f"{w}/eye.csv", index=False)
