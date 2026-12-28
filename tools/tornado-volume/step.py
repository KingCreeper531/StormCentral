"""
net-line, and net-line with depth, mid and column, learned in the usual folds.

  python step.py <whole folder> <values folder> <days.txt> <old.parquet> <new.parquet> [fixed]

fixed: the three from only the tilts that every storm pattern has, repeated low scans left out.
<whole folder>: 2023.parquet to 2025.parquet of storms/whole (tornado-tables). Writes both as the common judge reads them, at the
list's places (use gain.py --listed).
"""
import glob
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", "tornado-look"), os.path.join(HERE, "..", "tornado-look", "v2")]
import train as T  # noqa: E402

BASE = ["first", "_ptor10", "n_here", "n_wide", "n_chip", "n_max30", "n_mean30"]
THREE = ["depth", "mid", "column"]
OLD_S = 12 * 60


def join(d, folder, fixed=False):
    """The newest value of each storm that could be known at the row's time."""
    v = pd.concat([pd.read_parquet(f) for f in glob.glob(f"{folder}/*.parquet")])
    if fixed:
        v = v.drop(columns=["counts", "m", *THREE]).rename(columns=lambda c: c.removesuffix("_f"))
    v = v[v.day.isin(set(d.day))].dropna(subset=THREE, how="all")
    v = v.astype({"storm": "int64", "counts": "float64"}).sort_values(["counts", "m"], kind="stable")
    a = d[["day", "storm", "known"]].assign(row=np.arange(len(d))).astype({"storm": "int64", "known": "float64"}).sort_values("known", kind="stable")
    j = pd.merge_asof(a, v[["day", "storm", "counts", "m", *THREE]], left_on="known", right_on="counts", by=["day", "storm"]).sort_values("row")
    old = (j.known - j.m > OLD_S).to_numpy()
    z = j[THREE].to_numpy(float).copy()
    z[old] = np.nan
    return z


def held_out(x, y, day):
    u, k = np.unique(day, return_inverse=True)
    f, ok = np.array([T.fold(z) for z in u])[k], np.array([[T.apart(z, j) for j in range(5)] for z in u])[k]
    out, weight = np.full(len(y), np.nan), []
    for j in range(5):
        if (f == j).any():
            m = T.Line(x[ok[:, j]], y[ok[:, j]], c=1.0)
            out[f == j] = m.predict(x[f == j])
            weight.append(m.lr.coef_[0])
    return out, np.array(weight)


if __name__ == "__main__":
    whole, values, listed, old, new, *fixed = sys.argv[1:]
    days = set(open(listed).read().split())
    d = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(f"{whole}/20*.parquet"))])
    d["day"] = d.day.astype(str)
    d = d[d.day.isin(days) & (d["first"] >= 0.004)].reset_index(drop=True).rename(columns={"_track": "storm"})
    d["known"] = d._up + 30
    p = np.clip(d["first"].to_numpy(float), 1e-5, 1 - 1e-5)
    x = d[BASE].to_numpy(float).copy()
    x[:, 0], x[:, 1] = np.log(p / (1 - p)), np.nan_to_num(x[:, 1])
    z, y = join(d, values, bool(fixed)), d._y.to_numpy() > 0
    print(len(d), "rows,", round(100 * np.isfinite(z[:, 0]).mean(), 1), "of 100 with the three;", round(100 * np.isfinite(z[d["second"].to_numpy() >= 0.1, 0]).mean(), 1), "of 100 where the kept chance is 0.1 or more")
    for name, q, cols in ((old, x, BASE), (new, np.c_[x, z], BASE + THREE)):
        s, w = held_out(q, y, d.day.to_numpy())
        print(os.path.basename(name), "loss", round(float(-np.where(y, np.log(s), np.log(1 - s)).mean() * 1000), 2), "weights", {c: (round(float(v.mean()), 2), round(float(v.std()), 2)) for c, v in zip(cols, w.T)})
        o = d.assign(t=d.known, score=s, id=d.storm.astype(str)).rename(columns=lambda c: c[1:] if c in ("_lat", "_lon", "_east", "_north") else c)
        o[["day", "t", "lat", "lon", "east", "north", "score", "id"]].astype({"t": "float64"}).to_parquet(name)
