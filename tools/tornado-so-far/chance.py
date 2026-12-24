"""
Path 1's second step learned anew in its folds, with and without new numbers beside its own inputs, written for the common judge's gain.py.

  python chance.py <newer-days.parquet> <days.txt to learn from> <past.parquet> <out folder> <name=c1,c2,…> […]

Writes <name>.parquet, `plain.parquet` (the same inputs without new numbers) and `second.parquet` (net-line as it is). Places are the storm list's.
"""
import os
import sys

import numpy as np
import pandas as pd

import past as P

sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tornado-look", x) for x in ("v2", "")]
import train as T  # noqa: E402

OWN = ["first", "probtor10", "net", "net_max30", "net_mean30", "net_wide", "net_chip"]


def learn(x, y, day):
    """Each row's chance by its fold's model, which has learned nothing from the fold or the 3 days beside it."""
    u, k = np.unique(day, return_inverse=True)
    f = np.array([T.fold(d) for d in u])[k]
    out, w = np.full(len(y), np.nan), []
    for j in range(5):
        ok = np.array([T.apart(d, j) for d in u])[k]
        m = T.Line(x[ok], y[ok], c=1.0)
        out[f == j] = m.predict(x[f == j])
        w.append(m.lr.coef_[0])
    return out, np.mean(w, 0)


if __name__ == "__main__":
    path, listed, joined, to, *new = sys.argv[1:]
    os.makedirs(to, exist_ok=True)
    d = P.table(path, open(listed).read().split())
    more = pd.read_parquet(path)
    own = [c for c in OWN if c in more]
    d = d.drop(columns="first").join(more.loc[d.index, [*own, "right"]]).join(pd.read_parquet(joined))
    d["first"] = np.log(d["first"].clip(1e-5, 1 - 1e-5) / (1 - d["first"].clip(1e-5, 1 - 1e-5)))
    y, day = d.right.to_numpy(), d.day.to_numpy()
    base = d[["day", "t", "lat", "lon", "east", "north"]].assign(id=d.storm.astype(str))
    base.assign(score=d.second.astype(float)).to_parquet(f"{to}/second.parquet")
    for n in ("plain=", *new):
        name, cols = n.split("=")
        cols = own + [c for c in cols.split(",") if c]
        p, w = learn(d[cols].to_numpy(float), y, day)
        base.assign(score=p).to_parquet(f"{to}/{name}.parquet")
        print(name, {c: round(float(v), 2) for c, v in zip(cols, w)})
