"""Conditional logistic regression, ranges from redrawing blocks of days, and the run on made-up data."""
import sys

import numpy as np
import pandas as pd


def spline(x, knots):
    """Natural cubic spline, three columns, for four knots."""
    x = np.asarray(x, float)
    p = lambda u: np.maximum(u, 0) ** 3
    k = knots
    d = lambda j: (p(x - k[j]) - p(x - k[-1])) / (k[-1] - k[j])
    return np.c_[x, d(0) - d(-2), d(1) - d(-2)]


def prepare(s, covs, splines=("rot", "mid", "probtor", "rate")):
    X = []
    for c in covs:
        v = s[c].astype(float).values
        v = np.where(np.isfinite(v), v, np.nanmedian(v))
        if c in splines:
            k = np.quantile(v, [0.05, 0.35, 0.65, 0.95])
            v = spline(v, k) if len(np.unique(k)) == 4 else v[:, None]
        else:
            v = v[:, None]
        if v.std(0).max() > 0 and c != covs[0]:
            v = (v - v.mean(0)) / np.where(v.std(0) > 0, v.std(0), 1)
        X.append(v)
    return np.concatenate(X, 1)


def fit(X, case, sets, w=None, ridge=1e-3, start=None):
    """One case in each set. sets: 0..m-1, sorted; w: a weight for each set (redrawn days)."""
    m = sets[-1] + 1
    w = np.ones(m) if w is None else w
    b = np.zeros(X.shape[1]) if start is None else start.copy()
    at = np.r_[0, np.flatnonzero(np.diff(sets)) + 1]
    xc = X[case == 1]
    R = np.full(X.shape[1], ridge)
    R[0] = 1e-6
    for _ in range(40):
        e = X @ b
        e = np.exp(e - np.maximum.reduceat(e, at)[sets])
        p = e / np.add.reduceat(e, at)[sets]
        mu = np.add.reduceat(p[:, None] * X, at)
        g = w @ (xc - mu) - R * b
        pw = p * w[sets]
        H = (X * pw[:, None]).T @ X - (mu * w[:, None]).T @ mu + np.diag(R)
        s = np.linalg.solve(H, g)
        s *= min(1, 2 / max(abs(s).max(), 1e-9))
        b += s
        if abs(s).max() < 1e-7:
            break
    return b


def clogit(s, covs, boots=1000, seed=1, unit="block"):
    """The first covariate's odds ratio with a 95% range (days redrawn in blocks) and a two-sided p."""
    s = s.sort_values(["day", "set", "case"], ascending=[True, True, False]).copy()
    key = s.day.astype(str) + "/" + s.set.astype(str)
    s["k"] = pd.factorize(key)[0]
    X, case, sets = prepare(s, covs), s.case.values, s.k.values
    b = fit(X, case, sets)
    u = pd.factorize(s[unit].values[case == 1])[0]
    rng = np.random.default_rng(seed)
    B = []
    for _ in range(boots):
        c = np.bincount(rng.integers(0, u.max() + 1, u.max() + 1), minlength=u.max() + 1)[u].astype(float)
        try:
            B.append(fit(X, case, sets, c, start=b)[0])
        except np.linalg.LinAlgError:
            pass
    B = np.array(B)
    lo, hi = np.quantile(B, [0.025, 0.975]) if len(B) else (np.nan, np.nan)
    from math import erfc, sqrt
    se = B.std() if len(B) else np.nan
    return {"or": float(np.exp(b[0])), "lo": float(np.exp(lo)), "hi": float(np.exp(hi)), "p": erfc(abs(b[0]) / se / sqrt(2)) if se else np.nan,
            "se": float(se), "sets": int(sets[-1] + 1), "rows": len(s), "blocks": int(u.max() + 1)}


def madeup(s, target_sets, rounds=100, seed=5):
    """On the real sets (rotation, places, days) with made-up jumps: is an effect found, and is there quiet without one?"""
    rng = np.random.default_rng(seed)
    s = s[s.rot.notna()].copy()
    s["key"] = s.day + "/" + s.set.astype(str)
    z = ((s.rot - s.rot.mean()) / s.rot.std()).values
    keys = s.key.unique()
    byday = {d: list(k) for d, k in s.drop_duplicates("key").groupby("day").key}
    dd = list(byday)
    ix = {k: v for k, v in s.reset_index(drop=True).groupby("key").indices.items()}
    s = s.reset_index(drop=True)
    out = []
    for err in (0.0, 0.5):
        for true in (1.0, 1.3, 1.5, 1.75, 2.0):
            est, low, sig = [], [], []
            for r in range(rounds):
                pick, n = [], 0
                while n < target_sets:
                    d = dd[rng.integers(len(dd))]
                    pick.append(d)
                    n += len(byday[d])
                rows, st, bl = [], [], []
                q = 0
                for j, d in enumerate(pick):
                    dayshift = rng.normal(0, 0.4)
                    for k in byday[d]:
                        i = ix[k]
                        rows.append(i); st.append(np.full(len(i), q)); bl.append((j, dayshift, len(i))); q += 1
                i = np.concatenate(rows); st = np.concatenate(st)
                ds = np.repeat([b[1] for b in bl], [b[2] for b in bl])
                # Rotation drives the jump too; the true rotation decides, the measured one is what we get to see.
                jump = rng.random(len(i)) < 1 / (1 + np.exp(1.4 - 0.4 * z[i] - ds))
                # Who has the tornado: by rotation and jump.
                e = np.exp(1.0 * z[i] + np.log(true) * jump) * rng.exponential(1, len(i)) ** -1
                case = np.zeros(len(i), int)
                at = np.r_[0, np.flatnonzero(np.diff(st)) + 1]
                g = -np.log(-np.log(rng.random(len(i)))) + z[i] + np.log(true) * jump
                mx = np.maximum.reduceat(g, at)[st]
                case[g == mx] = 1
                zz = z[i] + rng.normal(0, err, len(i)) if err else z[i]
                X = np.c_[jump.astype(float), spline(zz, np.quantile(zz, [0.05, 0.35, 0.65, 0.95]))]
                X[:, 1:] /= X[:, 1:].std(0)
                b = fit(X, case, st)
                # Range by days: sandwich over days.
                p = np.exp(X @ b); p /= np.add.reduceat(p, at)[st]
                mu = np.add.reduceat(p[:, None] * X, at)
                U = X[case == 1][np.argsort(st[case == 1])] - mu
                dn = np.array([bb[0] for bb in bl])
                S = np.array([np.bincount(dn, U[:, c]) for c in range(U.shape[1])])
                H = (X * p[:, None]).T @ X - mu.T @ mu + np.eye(X.shape[1]) * 1e-6
                V = np.linalg.inv(H) @ (S @ S.T) @ np.linalg.inv(H)
                se = V[0, 0] ** 0.5
                est.append(b[0]); sig.append(b[0] / se > 2.5)  # strictest of four tests, two-sided 0.0125
            out.append({"rotation error": err, "true": true, "found": round(float(np.exp(np.median(est))), 2), "beyond p .0125": round(float(np.mean(sig)), 2)})
            print(out[-1], flush=True)
    return out
