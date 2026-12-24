"""
Conditional logistic regression with one tornado storm in each set, ranges and p from whole weather spells, and its test on
made-up data (PLAN.md).

  python clogit.py test <sets.parquet> <spells.txt> [rounds]      made-up signs on the real sets' sizes and spells
"""
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
from scipy.stats import norm


def fit(X, y, s, w=None, rounds=30):
    """X: rows × terms; y: 1 for the tornado storm; s: set numbers 0…n-1, sorted. w: weight of each set. → b, scores per set, information."""
    n = s[-1] + 1
    w = np.ones(n) if w is None else w
    b = np.zeros(X.shape[1])
    at = np.r_[0, np.flatnonzero(np.diff(s)) + 1]
    for _ in range(rounds):
        e = X @ b
        e = np.exp(e - np.maximum.reduceat(e, at)[s])
        q = e / np.add.reduceat(e, at)[s]
        m = np.add.reduceat(q[:, None] * X, at)
        U = X[y] - m
        D = X - m[s]
        I = (D * (q * w[s])[:, None]).T @ D
        d = np.linalg.solve(I + 1e-6 * np.eye(len(b)), (w[:, None] * U).sum(0))
        b += np.clip(d, -1, 1)
        if np.abs(d).max() < 1e-7:
            break
    return b, U, I


def spline(x, knots):
    """Natural cubic spline with 3 degrees of freedom, knots given (4 of them)."""
    k = np.asarray(knots, float)
    c = lambda t: np.maximum(x - t, 0) ** 3
    d = lambda j: (c(k[j]) - c(k[3])) / (k[3] - k[j])
    S = np.stack([x, d(0) - d(2), d(1) - d(2)], 1)
    return S / S.std(0)


def ready(d, sign, terms, curve=()):
    """Complete rows in sets that still have both sides. The sign comes first, in SD of the quiet storms."""
    d = d.dropna(subset=[sign, *terms, *curve])
    ok = d.groupby("set").tor.agg(["sum", "size"])
    d = d[d.set.isin(ok.index[(ok["sum"] == 1) & (ok["size"] > 1)])].sort_values(["set", "tor"], ascending=[True, False])
    z = lambda v: (v - v.mean()) / v.std()
    q = d.loc[~d.tor, sign]
    X = [((d[sign] - q.mean()) / q.std()).to_numpy()[:, None]] + [z(d[c]).to_numpy()[:, None] for c in terms]
    X += [spline(d[c].to_numpy(float), np.quantile(d[c], [0.05, 0.35, 0.65, 0.95])) for c in curve]
    return d, np.concatenate(X, 1), d.tor.to_numpy(bool), pd.factorize(d.set, sort=True)[0]


def odds(d, sign, terms=(), curve=(), draws=0, seed=1):
    """Odds ratio per SD of the sign, with p from scores summed over spells and a range from redrawing spells."""
    d, X, y, s = ready(d, sign, list(terms), list(curve))
    b, U, I = fit(X, y, s)
    sp = pd.factorize(d.spell[y])[0]
    G = np.zeros((sp.max() + 1, X.shape[1]))
    np.add.at(G, sp, U)
    g, V = len(G), np.linalg.inv(I)
    se = np.sqrt((V @ (G.T @ G) @ V)[0, 0] * g / (g - 1))
    r = dict(sign=sign, sets=len(U), spells=g, storms=len(d), b=b[0], se=se, odds=np.exp(b[0]), p=2 * norm.sf(abs(b[0]) / se), lo=np.exp(b[0] - 1.645 * se), hi=np.exp(b[0] + 1.645 * se))
    if draws:
        rnd, B = np.random.default_rng(seed), []
        for _ in range(draws):
            w = np.bincount(rnd.integers(0, g, g), minlength=g)[sp].astype(float)
            B.append(fit(X, y, s, w)[0][0])
        r |= dict(lo=np.exp(np.quantile(B, 0.05)), hi=np.exp(np.quantile(B, 0.95)))
    return r


def made_up(a):
    """
    Signs with a known effect on the real sets. Rotation drives tornadoes on a bent curve AND the signs; each spell has its
    own level; a storm that stands in several sets keeps its values. `effect`: log odds per SD of the part of the sign that
    rotation doesn't explain.
    """
    shape, effect, seed, repeat, noise, wrong, seen = a
    rnd = np.random.default_rng(seed)
    d = shape
    if repeat != 1:  # more or fewer sets of the same kind
        ids = d.set.unique()
        pick = rnd.choice(ids, int(round(len(ids) * repeat)))
        parts = {k: g for k, g in d.groupby("set")}
        d = pd.concat([parts[k].assign(set=f"{i}", spell=parts[k].spell.astype(str) + f"-{i // max(1, len(ids))}", name=parts[k].name + f"/{i // max(1, len(ids))}") for i, k in enumerate(pick)])
    d = d[["set", "spell", "name"]].reset_index(drop=True)
    u = d.drop_duplicates("name").copy()
    lev = pd.Series(rnd.normal(0, 0.7, u.spell.nunique()), index=u.spell.unique())
    u["rot"] = rnd.normal(0, 1, len(u)) + u.spell.map(lev).to_numpy()
    u["trend"] = 0.4 * u.rot + rnd.normal(0, 1, len(u))
    own = rnd.normal(0, 1, len(u))
    u["sign"] = 0.6 * np.tanh(u.rot) * 1.5 + 0.2 * u.trend + own + u.spell.map(lev).to_numpy()
    u["eta"] = 1.2 * np.tanh(u.rot) + 0.3 * u.trend + effect * own
    d = d.merge(u.drop(columns=["spell", "set"]), on="name")
    # Which storm of the set makes the tornado: drawn with the odds above.
    d["key"] = d.eta + rnd.gumbel(0, 1, len(d))
    d["tor"] = d.key == d.groupby("set").key.transform("max")
    swap = d.set.map({k: rnd.random() < wrong for k in d.set.unique()})
    any_ = d.set.groupby(d.set).transform(lambda g: rnd.random(len(g))).astype(float)
    d["tor"] = np.where(swap, any_ == any_.groupby(d.set).transform("max"), d.tor)
    e = u.assign(e1=rnd.normal(0, noise, len(u)) * u.rot.std(), e2=rnd.normal(0, noise, len(u)) * u.trend.std(), near=rnd.random(len(u)) < seen)[["name", "e1", "e2", "near"]]
    d = d.merge(e, on="name")
    d["rot"], d["trend"] = d.rot + d.e1, d.trend + d.e2
    d = d[d.near]
    full = odds(d, "sign", ["trend"], ["rot"])
    bare = odds(d, "sign")
    return full["b"], full["se"], full["p"], bare["b"], bare["p"], u["sign"].std()


if __name__ == "__main__":
    m = pd.read_parquet(sys.argv[2])
    sp = {d: i for i, l in enumerate(open(sys.argv[3])) for d in l.split()}
    m["spell"] = [sp.get(d, d) for d in m.day]
    n = m.groupby("set").tor.agg(["size"])["size"]
    m = m[m.set.isin(n.index[n > 1])]
    rounds = int(sys.argv[4]) if len(sys.argv) > 4 else 300
    print("sets", m.set.nunique(), "spells", m.spell.nunique())
    with Pool(4) as p:
        for name, repeat, noise, wrong, seen in (("ideal", 2.2, 0, 0, 1), ("rotation noisy (0.5 SD)", 2.2, 0.5, 0, 1), ("noisy, a fifth of the tornadoes on the wrong storm", 2.2, 0.5, 0.2, 1), ("the same, only 6 of 10 storms near enough", 2.2, 0.5, 0.2, 0.6)):
            print(name)
            for true in (1.0, 1.4, 1.7, 2.0):
                r = np.array(p.map(made_up, [(m, np.log(true), k, repeat, noise, wrong, seen) for k in range(rounds)], chunksize=10))
                hit = lambda a: 100 * ((r[:, 2] < a) & (r[:, 0] > 0)).mean()
                print(f"  true {true}: found {np.exp(np.median(r[:, 0]) / np.median(r[:, 5])):.2f} per SD of the free part, {np.exp(np.median(r[:, 0])):.2f} per SD of the sign | p<.05 {hit(.05):.0f}%, p<.0125 {hit(.0125):.0f}%, p<.0125 and 1.4 or more {100 * ((r[:, 2] < .0125) & (r[:, 0] > np.log(1.4))).mean():.0f}% | smallest error {np.median(r[:, 1]):.3f}", flush=True)
