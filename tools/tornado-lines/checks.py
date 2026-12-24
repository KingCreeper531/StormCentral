"""
After the gate's result, to explain it; decides nothing:  python checks.py <places folder> <lines folder> <days.txt>
"""
import glob
import sys

import numpy as np
import pandas as pd

import gate

places, lines, listed = sys.argv[1:4]
days = open(listed).read().split()
t = pd.concat([pd.read_parquet(f, columns=["day", "row", "right", "minutes_to_it"]) for f in glob.glob(f"{places}/places-*.parquet")])
q = gate.rows(lines, days).merge(t, on=["day", "row"], validate="1:1")
q["right"] = q.right.astype(bool)
q = q[~q.right | q.minutes_to_it.between(0, 30)].reset_index(drop=True)
V, y, p, d = gate.nine(q), q.right.to_numpy(), q.blend.to_numpy(float), q.day.to_numpy()
say = lambda n, r: print(f"{n:52s} {np.exp(r[0]):.2f} [{np.exp(np.percentile(r[1], 2.5)):.2f} to {np.exp(np.percentile(r[1], 97.5)):.2f}]  {r[2]} right of {r[3]}")
print("Without path 2's chance accounted for:")
flat = np.random.default_rng(0).uniform(0.02, 0.0200001, len(q))  # the same chance everywhere
for c in V:
    say(c, gate.odds(V[c].to_numpy(float), flat, y, d))
b = V["5 bulge"].to_numpy(float)
big = q[q.right].day.value_counts().index[:3].tolist()
print("The bulge, beside the chance:")
k = ~np.isin(d, big)
say("without the three days with most right rows", gate.odds(b[k], p[k], y[k], d[k]))
for n, k in (("front edge facing 30 knots and more", V.iloc[:, 0] >= 30 * gate.KNOT), ("less than 30 knots", V.iloc[:, 0] < 30 * gate.KNOT)):
    k = k.to_numpy()
    say(n, gate.odds(b[k], p[k], y[k], d[k]))
print("Rows with a tornado in the next 30 minutes, of 100, by the bulge (km):")
print((100 * pd.Series(y).groupby(pd.cut(b, [-99, -5, 0, 5, 10, 99]), observed=True).mean()).round(1).to_string())
