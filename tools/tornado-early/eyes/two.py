#!/usr/bin/env python3
"""How far two pairs of eyes agree, and both together:  python two.py <answers.csv> <answers-b.csv> <key.csv>"""
import sys

import numpy as np
import pandas as pd
from scipy.stats import rankdata, spearmanr

a, b, k = (pd.read_csv(f).set_index("number") for f in sys.argv[1:4])
x, y, t, w = a.chance.to_numpy(float), b.chance.reindex(a.index).to_numpy(float), (k.kind.reindex(a.index) == "tornado").to_numpy(), k.warned.reindex(a.index).to_numpy(bool)
r = np.random.default_rng(0)


def boot(f, *groups):
    d = [f(np.concatenate([r.choice(g, len(g)) for g in groups])) for _ in range(5000)]
    return f"90% [{np.nanpercentile(d, 5):.2f} to {np.nanpercentile(d, 95):.2f}]"


def won(s, u, v):
    return 100 * ((s[u][:, None] > s[v]).mean() + (s[u][:, None] == s[v]).mean() / 2)


i = np.arange(len(x))
rank = lambda j: spearmanr(x[j], y[j])[0]
for name, g in (("all 48", [i[t], i[~t]]), ("tornado", [i[t]]), ("ordinary", [i[~t]])):
    print(f"agreement of the order (1: the same, 0: none), {name:9s} {rank(np.concatenate(g)):.2f}  {boot(rank, *g)}")
top = lambda s: set(np.argsort(-s, kind="stable")[:16])
both = top(x) & top(y)
print(f"among each one's 16 highest: {len(both)} the same (5.3 by chance), {sum(t[list(both)])} of them tornadoes; the first alone has {sum(t[list(top(x))])}, the second {sum(t[list(top(y))])}")
z = (rankdata(x) + rankdata(y)) / 2
for name, v in (("all ordinary", i[~t]), ("ordinary with a warning", i[~t & w]), ("without one", i[~t & ~w])):
    d = [won(z, r.choice(i[t], t.sum()), r.choice(v, len(v))) for _ in range(5000)]
    print(f"both together (mean rank) against {name:24s} {won(z, i[t], v):.1f}  90% [{np.percentile(d, 5):.0f} to {np.percentile(d, 95):.0f}]")
d = []
for _ in range(5000):
    u, v = r.choice(i[t], t.sum()), r.choice(i[~t], (~t).sum())
    d.append(won(x, u, v) - won(y, u, v))
print(f"first minus second: {won(x, i[t], i[~t]) - won(y, i[t], i[~t]):.1f}  90% [{np.percentile(d, 5):.0f} to {np.percentile(d, 95):.0f}]")
