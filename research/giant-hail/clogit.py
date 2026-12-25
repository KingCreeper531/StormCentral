"""
Conditional logistic regression with one event in each set, ranges and p from whole weather spells (from branch storm-twins,
tools/storm-twins/clogit.py; ranges here are 95%).
"""
import warnings

import numpy as np
import pandas as pd
from scipy.stats import norm


warnings.filterwarnings("ignore", category=RuntimeWarning)  # a round without an answer counts as not passed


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


UNIT = {}  # signs with a fixed mean and SD, instead of those of the small storms at hand


def ready(d, sign, terms, curve=()):
    """Complete rows in sets that still have both sides. The sign comes first, in SD of the quiet storms."""
    d = d.dropna(subset=[sign, *terms, *curve])
    ok = d.groupby("set").tor.agg(["sum", "size"])
    d = d[d.set.isin(ok.index[(ok["sum"] == 1) & (ok["size"] > 1)])].sort_values(["set", "tor"], ascending=[True, False])
    z = lambda v: (v - v.mean()) / v.std()
    q = d.loc[~d.tor, sign]
    mid, sd = UNIT.get(sign, (q.mean(), q.std()))
    X = [((d[sign] - mid) / sd).to_numpy()[:, None]] + [z(d[c]).to_numpy()[:, None] for c in terms]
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
    r = dict(sign=sign, sets=len(U), spells=g, storms=len(d), b=b[0], se=se, odds=np.exp(b[0]), p=2 * norm.sf(abs(b[0]) / se), lo=np.exp(b[0] - 1.96 * se), hi=np.exp(b[0] + 1.96 * se))
    if draws:
        rnd, B = np.random.default_rng(seed), []
        for _ in range(draws):
            w = np.bincount(rnd.integers(0, g, g), minlength=g)[sp].astype(float)
            B.append(fit(X, y, s, w)[0][0])
        r |= dict(lo=np.exp(np.quantile(B, 0.025)), hi=np.exp(np.quantile(B, 0.975)))
    return r


def simex(d, sign, terms, curve, error, seed=1, copies=12):
    """
    The odds as they would be without the error of the rotation's terms: noise is added in steps, and the line of the results
    is followed back to none (quadratic; Cook and Stefanski). error: column → its SD, a number or one per row's storm.
    A storm that stands in several sets gets the same noise in each.
    """
    rnd = np.random.default_rng(seed)
    base = odds(d, sign, terms, curve)
    lam, B, V = [0.0, 0.5, 1.0, 1.5, 2.0], [base["b"]], [base["se"] ** 2]
    k = pd.factorize(d.name)[0]
    for l in lam[1:]:
        b, v = [], []
        for _ in range(copies):
            e = d.assign(**{c: d[c] + np.sqrt(l) * sd * rnd.normal(0, 1, k.max() + 1)[k] for c, sd in error.items()})
            r = odds(e, sign, terms, curve)
            b.append(r["b"]), v.append(r["se"] ** 2)
        B.append(np.mean(b)), V.append(np.mean(v) - np.var(b, ddof=1))
    back = lambda y: float(np.polyval(np.polyfit(lam, y, 2), -1))
    b, se = back(B), np.sqrt(max(back(V), base["se"] ** 2))
    return base | dict(b=b, se=se, odds=np.exp(b), lo=np.exp(b - 1.96 * se), hi=np.exp(b + 1.96 * se), p=2 * norm.sf(abs(b) / se), uncorrected=base["odds"], uncorrected_p=base["p"])
