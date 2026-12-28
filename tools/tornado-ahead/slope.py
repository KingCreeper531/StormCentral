"""python slope.py <moments.parquet>…: how much had path 1's first chance risen in the 12 minutes before? No scan, no score."""
import sys

import numpy as np
import pandas as pd

import base as B

lab = lambda x: np.log(x / (1 - x))
for f in sys.argv[1:]:
    m = pd.read_parquet(f)
    name = "older-days.parquet" if m.day.max() < "2023" else "newer-days.parquet"
    d = pd.read_parquet(f"{B.DATA}/{name}", columns=["day", "storm", "known", "first"], filters=[("day", "in", sorted(set(m.day)))])
    d["t"], d["day"] = d.known.astype("int64") / 1000, d.day.astype(str)
    by = {k: (g.t.to_numpy(), lab(g["first"].to_numpy(float))) for k, g in d.sort_values("t").groupby(["day", "storm"])}
    r = []
    for x in m.itertuples():
        t, z = by[x.day, x.storm]
        i = np.searchsorted(t, x.t - 720, side="right") - 1
        r.append(lab(x.first) - z[i] if i >= 0 and x.t - 720 - t[i] < 300 else np.nan)
    m["rise"] = r
    m = m[m.y >= 0]
    side = np.where(m.y == 1, "to come", np.where(m["first"] >= 0.05, "ordinary, 0.05 and more", "ordinary, below"))
    print(f.split("/")[-2], m.groupby(side).rise.agg(["median", lambda x: (x.dropna() > 0).mean(), "count"]).round(2).to_string(header=False), sep="\n")
    p, n = m[m.y == 1].dropna(subset="rise"), m[m.y == 0].dropna(subset="rise")
    a, b = lab(n["first"].to_numpy(float)), n.rise.to_numpy()
    won = [np.mean((x.rise > b[k]) + 0.5 * (x.rise == b[k])) for x in p.itertuples() if (k := np.abs(a - lab(x.first)) < 0.1).any()]
    print(f"  at the same chance the rise is larger for the one to come in {100 * np.mean(won):.0f} of 100 pairs")
