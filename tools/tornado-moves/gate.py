"""
Do the numbers of measure.py say anything beside the "net-line" chance? (PLAN.md)

  python gate.py <measured folder> <Storm Events folder> --made-up     only the smallest effect that can be seen; reads no tornado
  python gate.py <measured folder> <Storm Events folder>
"""
import glob
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
from scipy.stats import norm, rankdata

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [f"{HERE}/../tornado-proof", f"{HERE}/../tornado-look"]
NUMBERS = {"right": 1, "along": -1, "right_more": 1, "met": 1, "meets": 1, "crowd": -1, "inflow": -1, "end": -1}
YES = ("met", "meets")
DRAWS = 1000


def curve(p):
    """The chance as a smooth curve: natural cubic spline of its logit, knots at five ranks."""
    x = np.log(p / (1 - p))
    k = np.quantile(x, [0.05, 0.275, 0.5, 0.725, 0.95])
    c = lambda a: np.maximum(x - a, 0) ** 3
    d = lambda i: (c(k[i]) - c(k[-1])) / (k[-1] - k[i])
    b = np.stack([x, *(d(i) - d(3) for i in range(3))], 1)
    # Made independent of each other, or Newton's steps don't settle.
    q = np.linalg.qr(np.c_[np.ones(len(x)), (b - b.mean(0)) / b.std(0)])[0]
    return np.c_[np.ones(len(x)), q[:, 1:] * np.sqrt(len(x))]


def fit(X, y, w, b=None, rounds=50):
    """Logistic regression by Newton's steps, each halved until the likelihood grows. Stops with an error if it doesn't settle."""
    if b is None:
        b = np.zeros(X.shape[1])
        b[0] = np.log((w @ y + 0.5) / (w @ (1 - y) + 0.5))
    like = lambda b: (lambda e: w @ (y * e - np.logaddexp(0, e)))(X @ b)
    now = like(b)
    for _ in range(rounds):
        p = 1 / (1 + np.exp(-(X @ b)))
        g = X.T @ (w * (y - p))
        s = np.linalg.solve((X * (w * p * (1 - p))[:, None]).T @ X + 1e-6 * np.eye(len(b)), g)
        if g @ s < 1e-6:
            return b
        f = 1.0
        while (new := like(b + f * s)) < now and f > 1e-6:
            f /= 2
        b, now = b + f * s, new
    raise RuntimeError("the fit doesn't settle")


def draws(block, n=DRAWS, seed=1):
    g = np.random.default_rng(seed)
    u, i = np.unique(block, return_inverse=True)
    return [np.bincount(g.integers(0, len(u), len(u)), minlength=len(u))[i].astype(float) for _ in range(n)]


def number(a):
    d, c = a
    d = d[d[c].notna()]
    z = d[c].to_numpy(float) if c in YES else norm.ppf((rankdata(d[c]) - 0.5) / len(d))
    if c not in YES:
        z = (z - z.mean()) / z.std()
    X, y, one = np.c_[curve(d.second.clip(1e-4, 0.99).to_numpy(float)), z], d.y.to_numpy(float), np.ones(len(d))
    b = fit(X, y, one)
    s = np.array([fit(X, y, w, b)[-1] for w in draws(d.block.to_numpy())])
    se = float(s.std())
    out = dict(number=c, rows=len(d), storms=int(d.groupby(["day", "storm"], observed=True).ngroups), tornado_rows=int(y.sum()), odds=float(np.exp(b[-1])), low=float(np.exp(np.quantile(s, 0.025))), high=float(np.exp(np.quantile(s, 0.975))), p=float(2 * norm.sf(abs(b[-1]) / se)), se=se)
    if c in YES:
        out["yes"] = int(z.sum())
        out["yes_with_tornado"] = int(y[z > 0].sum())
    u = np.unique(d.block)
    half = np.isin(d.block, np.random.default_rng(1).permutation(u)[: len(u) // 2])
    big = d.groupby("day", observed=True).y.sum().nlargest(3).index
    for k, m in (("half_1", half), ("half_2", ~half), ("without_3_biggest", ~d.day.isin(big).to_numpy())):
        out[k] = float(np.exp(fit(X[m], y[m], one[m])[-1])) if y[m].sum() > 3 else None
    return out


def truth(d, events):
    """y: a tornado touches down in the next 30 minutes; rows with one near that had begun are dropped."""
    import judge as J
    import truth as T

    tor = T.tornadoes(sorted(glob.glob(f"{events}/*.csv.gz")))
    t0, t1 = (np.array([q[k] for q in tor]) for k in ("t0", "t1"))
    d = J.at_tornado(d.assign(t=d.k.astype(float)))
    y, drop, which = np.zeros(len(d)), np.zeros(len(d), bool), [None] * len(d)
    q = tuple(d[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north"))
    for day in d.day.unique():
        r = np.flatnonzero(d.day == day)
        near = [tor[i] for i in np.flatnonzero((t1 > q[0][r].min() - 600) & (t0 < q[0][r].max() + 2400))]
        points = J.path(near)
        for i in r:
            got = [near[k] for k in J.right(q, i, points)] if len(points[0]) else []
            drop[i] = any(x["t0"] <= q[0][i] for x in got)
            y[i] = bool(got)
            which[i] = got[0]["id"] if got else None
    d = d.assign(y=y, which=which)
    print("rows left out, tornado already begun:", int(drop.sum()))
    return d[~drop].reset_index(drop=True)


def made_up(d, seed=1):
    """Outcomes drawn from the chance itself, one draw for each storm and half hour: no tornado is read."""
    g = np.random.default_rng(seed)
    w = d.day.astype(str) + "/" + d.storm.astype(str) + "/" + (d.k // 1800).astype(str)
    _, i = np.unique(w, return_inverse=True)
    return d.assign(y=(g.random(i.max() + 1)[i] < d.second).astype(float))


def main():
    folder, events = sys.argv[1:3]
    d = pd.concat([pd.read_parquet(f).astype({"day": str}) for f in sorted(glob.glob(f"{folder}/*.parquet"))], ignore_index=True)
    d[list(NUMBERS)] = d[list(NUMBERS)].astype(float)  # days without a row have no types
    d["block"] = [pd.Timestamp(x).toordinal() // 5 for x in d.day]
    print(d.day.nunique(), "days with rows,", len(d), "rows")
    blind = "--made-up" in sys.argv
    d = made_up(d) if blind else truth(d, events)
    with Pool(4) as p:
        r = pd.DataFrame(p.map(number, [(d, c) for c in NUMBERS], chunksize=1))
    z = norm.isf(0.025 / len(r)) + norm.isf(0.2)
    r["smallest_seen"] = np.exp(z * r.se)
    if blind:
        print(r[["number", "rows", "storms", "smallest_seen"] + ["yes"]].round(2).to_string(index=False))
        return
    o = np.argsort(r.p.to_numpy())
    h = np.empty(len(r))
    h[o] = np.minimum(np.maximum.accumulate(r.p.to_numpy()[o] * (len(r) - np.arange(len(r)))), 1)
    r["holm"] = h
    s = r.number.map(NUMBERS)
    lim = np.where(r.number.isin(YES), 1.5, 1.15)
    same = lambda c: r[c].map(lambda v: v is not None and v == v and v > 0 and (v > 1)) == (r.odds > 1)
    r["expected"] = (r.odds > 1) == (s > 0)
    r["stands_out"] = (r.holm < 0.05) & (np.maximum(r.odds, 1 / r.odds) >= lim) & r.expected & same("half_1") & same("half_2") & same("without_3_biggest")
    print(r.drop(columns="se").round(3).to_string(index=False))
    print("tornadoes behind the rows:", d.which.nunique())
    json.dump(r.to_dict("records"), open(f"{HERE}/gate.json", "w"), indent=1)


if __name__ == "__main__":
    main()
