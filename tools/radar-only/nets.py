"""
Numbers 14 and 15: networks A (tornado-ahead, nets2) and W (tornado-warned, nets) for every row at the reading border or above. No outcome is read.

  python nets.py scale <rows' chances: folder of first.py> <older-days.parquet of tornado-tables> <scale.json>
  python nets.py <rows>|<rows-half-2.parquet> <folder of first.py>|- <out of read.py>[,…] <scale.json> <days.txt> <out.parquet>

A gets the radar-only first chance translated to the scale it learned with (point 4 of the rule): the chance with the same rank, counted from the highest down, among version 1's
first chances on `teach`. On `teach` each day is scored by the one network that hasn't learned from it; elsewhere by the mean of the five.
A: the newest look of the last 12 minutes and those within 3 minutes of 6 and 12 minutes before it. W: the newest and those within 4 minutes of 8, 16 and 24
minutes before it, all four or nothing. A look counts 55 s after its last used ray.
"""
import json
import os
import sys
import zlib
from multiprocessing import get_context

import numpy as np
import pandas as pd

from ideas import OLD_S, READING, READY_S, nearest, other
import second_rows as R2  # radar-only's: helpers have to be forked, a spawned one would find tornado-ahead's file of that name
import which_days as D
import train as T

A, W = other("learn_a", "tornado-ahead", "learn.py"), other("learn_w", "tornado-warned", "learn.py")
HERE = os.path.dirname(os.path.abspath(__file__))
_net = {}
assert os.path.dirname(os.path.abspath(R2.__file__)) == HERE


def nets(kind):
    import torch

    torch.set_num_threads(1)
    if kind not in _net:
        got = []
        for f in range(5):
            n = A.network(18, 4) if kind == "A" else W.network(4 * W.LAYERS + 3, 1)
            n.load_state_dict(torch.load(os.path.join(HERE, "..", *(("tornado-ahead", "nets2", f"A{f}.pt") if kind == "A" else ("tornado-warned", "nets", f"{f}.pt")))))
            got.append(n.eval())
        _net[kind] = got
    return _net[kind]


def one(a):
    day, folder, first, looks, scale = a
    d = R2.chosen(day, folder, first)
    d = d[d["first"] >= READING].sort_values(["storm", "t"]).reset_index(drop=True)
    f = [f"{q}/{day}.parquet" for q in looks if os.path.exists(f"{q}/{day}.parquet")]
    assert len(f) == 1, (day, f)
    g = pd.read_parquet(f[0])
    if not len(d) or "a" not in g:
        return pd.DataFrame({"day": day, "row": d.row, "A": np.nan, "W": np.nan})
    g = g.sort_values("start", kind="stable").reset_index(drop=True)
    pic = {k: g[k].map(lambda b: isinstance(b, bytes)).to_numpy() for k in "aw"}
    start, end, by = g.start.to_numpy(float), g.end.to_numpy(float), {k: v.index.to_numpy() for k, v in g.groupby("storm")}
    at = {"a": np.full((len(d), 3), -1), "w": np.full((len(d), 4), -1)}
    for i, q in enumerate(d.itertuples()):
        k = by.get(q.storm)
        if k is None:
            continue
        for c, back, off in (("a", (0, 360, 720), 180), ("w", (0, 480, 960, 1440), 240)):
            j = k[pic[c][k] & (end[k] + READY_S <= q.t)]
            if not len(j) or start[j[-1]] < q.t - OLD_S:
                continue
            new = j[-1]
            for n, b in enumerate(back):
                z = new if not n else (lambda v: j[v] if v >= 0 and j[v] != new else -1)(nearest(start[j], start[new] - b, off))
                at[c][i, n] = z
    out = pd.DataFrame({"day": day, "row": d.row, "A": np.nan, "W": np.nan})
    fold = [T.fold(day)] if day in D.TEACH else range(5)

    def unpack(c, shape):
        """The needed pictures, and the places of `at` in them."""
        need = np.unique(at[c][at[c] >= 0])
        x = np.stack([np.frombuffer(zlib.decompress(g[c].iat[i]), np.uint8).reshape(shape) for i in need]) if len(need) else np.zeros((1, *shape), np.uint8)
        return x, np.where(at[c] >= 0, np.searchsorted(need, at[c]), -1)

    k = np.flatnonzero(at["a"][:, 0] >= 0)
    if len(k):
        x, i = unpack("a", (5, A.N, A.N))
        new = g.iloc[at["a"][k, 0]]
        m = d.iloc[k][["east", "north", "first"]].assign(km=new.km.to_numpy(), az=new.az.to_numpy()).reset_index(drop=True)
        m["first"] = np.interp(np.log(m["first"]), np.log(scale["here"]), scale["there"]).clip(1e-4, 0.9999)
        q, side, km = A.numbers(m, i[k]), A.beam(m), ((m.km.to_numpy(float) - 75) / 40).astype(np.float32)
        out.loc[k, "A"] = np.mean([A.predict(nets("A")[f], x, i[k], q, side, km, 3) for f in fold], 0)
    k = np.flatnonzero((at["w"] >= 0).all(1))
    if len(k):
        x, i = unpack("w", (W.LAYERS, W.N, W.N))
        _, u, back = np.unique(at["w"][k], axis=0, return_index=True, return_inverse=True)  # rows with the same four looks get the same number
        new = g.iloc[at["w"][k[u], 0]]
        km = ((new.km.to_numpy(float) - 75) / 40).astype(np.float32)
        out.loc[k, "W"] = np.mean([W.predict(nets("W")[f], x, i[k[u]], new[["w_ahead", "w_right"]].to_numpy(np.float32), km) for f in fold], 0)[back.ravel()]
    return out


if __name__ == "__main__":
    if sys.argv[1] == "scale":
        _, _, first, older, out = sys.argv
        here = -np.sort(-np.concatenate([np.load(f"{first}/chances/{d}.npy") for d in sorted(D.TEACH)]))
        o = pd.read_parquet(older, columns=["day", "first"])
        there = -np.sort(-o[o.day.astype(str).isin(D.TEACH)]["first"].to_numpy(float))
        n = np.unique(np.geomspace(1, min((here >= 0.01).sum(), len(there)), 200).astype(int)) - 1
        x, y = here[n][::-1].astype(float), there[n][::-1]
        k = np.r_[True, np.diff(x) > 0]
        json.dump({"here": x[k].tolist(), "there": y[k].tolist()}, open(out, "w"))
        print(len(here), len(there), {v: round(float(np.interp(np.log(v), np.log(x[k]), y[k])), 4) for v in (0.0205, 0.05, 0.1, 0.16392, 0.3, 0.6)})
        raise SystemExit
    folder, first, looks, scale, listed, out = sys.argv[1:]
    scale = json.load(open(scale))
    with get_context("fork").Pool(4) as p:
        r = pd.concat(p.map(one, [(d, folder, first, looks.split(","), scale) for d in open(listed).read().split()], chunksize=1), ignore_index=True)
    r.astype({"row": "int64"}).to_parquet(out, index=False)
    print(r.day.nunique(), "days", len(r), "rows; of 100 with A", round(100 * r.A.notna().mean(), 1), "with W", round(100 * r.W.notna().mean(), 1))
