#!/usr/bin/env python3
"""The blind look counted by the README's rule:  python count.py <answers.csv> <key.csv>"""
import sys

import numpy as np
import pandas as pd

a = pd.read_csv(sys.argv[1]).merge(pd.read_csv(sys.argv[2]), on="number", validate="1:1")
assert len(a) == 48 and a.chance.notna().all()


def won(x, y):
    return 100 * ((x[:, None] > y).mean() + (x[:, None] == y).mean() / 2)


def say(name, q, c, plain=None):
    x, y = (q[c][q.kind == k].to_numpy(float) for k in ("tornado", "ordinary"))
    r = np.random.default_rng(0)
    d = [won(r.choice(x, len(x)), r.choice(y, len(y))) for _ in range(10000)]
    print(f"{name:52s} {won(x, y):5.1f}  90% [{np.percentile(d, 5):.0f} to {np.percentile(d, 95):.0f}]  99% [{np.percentile(d, 0.5):.0f} to {np.percentile(d, 99.5):.0f}]  {len(x)} and {len(y)}; middle {np.median(x):g} and {np.median(y):g}")
    return won(x, y), np.percentile(d, 5)


w, low = say("THE NUMBER: chance, tornado against ordinary", a, "chance")
print("SOMETHING TO SEE" if w >= 65 and low > 50 else "NOT SHOWN")
warned = a[(a.kind == "tornado") | a.warned]
say("against the ordinary ones with a warning", warned, "chance")
say("against those without one", a[(a.kind == "tornado") | ~a.warned], "chance")
k = a.known.astype(str).str.lower().isin(["yes", "true", "1"])
say("without the known storms", a[~k], "chance")
say("this path's own chance", a, "best")
print("known:", pd.crosstab(a.kind, k).to_dict())
print("\nsigns that weighed most:")
print(pd.crosstab(a.main_sign, a.kind).to_string())
skip = {"number", "chance", "main_sign", "seen", "known", "kind", "case", "begins", "warned", "best", "km", "seed"}
print("\npoints for each sign, deciding nothing:")
for c in a.columns:
    if c not in skip and pd.api.types.is_numeric_dtype(a[c]):
        say("  " + c, a[a[c].notna()], c)
