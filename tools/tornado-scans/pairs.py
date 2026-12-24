"""
How often is the model's addition higher for the tornadic one of a pair with nearly the same chance? And the small models themselves.
Nothing here reads a file, so it can be tried on made-up numbers (test_gate.py).
"""
import datetime as dt

import numpy as np

NEAR, DRAWS, BLOCK = 0.1, 10_000, 5
GROUP = 17  # 16 main directions and the map's highest value


def fold(day, n=5, block=14):
    """The paths' own folds (tornado-look/v2/train.py, which can't be loaded beside the common judge: both have a judge.py)."""
    return dt.date.fromisoformat(day).toordinal() // block % n


def apart(day, f, days=3):
    d = dt.date.fromisoformat(day)
    return all(fold(str(d + dt.timedelta(days=k))) != f for k in range(-days, days + 1))


def wins(base, add, y, w, block, need=None):
    """
    Per tornadic row and block: weight of its partners there, and of those it beats (a tie is half).
    base: log odds of path 1. need(i, js): which partners may be used, all if None.
    """
    pos, neg = np.flatnonzero(y), np.flatnonzero(~y)
    neg = neg[np.argsort(base[neg], kind="stable")]
    lo, hi = np.searchsorted(base[neg], base[pos] - NEAR), np.searchsorted(base[neg], base[pos] + NEAR, side="right")
    n = block.max() + 1
    win, all_ = np.zeros((len(pos), n)), np.zeros((len(pos), n))
    for k, (i, a, b) in enumerate(zip(pos, lo, hi)):
        j = neg[a:b]
        if need is not None:
            j = j[need(i, j)]
        d = add[i] - add[j]
        win[k] = np.bincount(block[j], w[j] * ((d > 0) + 0.5 * (d == 0)), n)
        all_[k] = np.bincount(block[j], w[j], n)
    return win, all_, w[pos], block[pos]


def share(parts, times):
    """The number (0 to 100) for each column of `times` (how often each block counts)."""
    win, all_, w, b = parts
    a, n = win @ times, all_ @ times
    v = w[:, None] * times[b] * (n > 0)
    return 100 * (v * np.divide(a, n, out=np.zeros_like(a), where=n > 0)).sum(0) / np.maximum(v.sum(0), 1e-12)


def drawn(n, seed=1, draws=DRAWS):
    return np.random.default_rng(seed).multinomial(n, np.full(n, 1 / n), draws).T.astype(float)


def counted(parts, times):
    one = float(share(parts, np.ones((times.shape[0], 1)))[0])
    many = np.concatenate([share(parts, times[:, k : k + 500]) for k in range(0, times.shape[1], 500)])
    return one, many


def logit_fit(x, y, w, start, c, steps=30):
    """Logistic regression by Newton's steps; path 1's log odds stay as they are, the intercept isn't shrunk."""
    X = np.c_[x, np.ones(len(x))]
    b, r = np.zeros(X.shape[1]), np.r_[np.full(x.shape[1], c), 1e-6]
    for _ in range(steps):
        p = 1 / (1 + np.exp(-(start + X @ b)))
        g = X.T @ (w * (p - y)) + r * b
        s = np.linalg.solve((X * (w * np.maximum(p * (1 - p), 1e-6))[:, None]).T @ X + np.diag(r), g)
        s *= min(1, 2 / max(np.abs(s).max(), 1e-12))
        b -= s
        if np.abs(s).max() < 1e-6:
            break
    return b


def loss(x, y, w, start, b):
    z = start + np.c_[x, np.ones(len(x))] @ b
    return float((w * (np.logaddexp(0, z) - y * z)).sum() / w.sum())


class Squeeze:
    """Each scan's 256 inner values → 16 main directions; found on learning rows only, the same for every scan of a storm."""

    def __init__(self, newest):
        inner, top = newest[:, :-1], newest[:, -1]
        self.m, self.s = inner.mean(0), np.maximum(inner.std(0), 1e-3)
        z = (inner - self.m) / self.s
        val, vec = np.linalg.eigh(z.T @ z / len(z))
        self.v = vec[:, ::-1][:, : GROUP - 1] / np.sqrt(np.maximum(val[::-1][: GROUP - 1], 1e-6))
        self.t = top.mean(), max(top.std(), 1e-3)

    def __call__(self, a):
        return np.c_[((a[:, :-1] - self.m) / self.s) @ self.v, (a[:, -1] - self.t[0]) / self.t[1]]


def inputs(q, scans, have, way):
    """scans: rows × 4 × 257, newest first; have: how many there are. Way A: the newest. B: also the older ones' mean, and the change."""
    new = q(scans[:, 0])
    if way == "A":
        return new
    old, n = np.zeros_like(new), np.zeros(len(new))
    for k in range(1, scans.shape[1]):
        on = have > k
        if on.any():
            old[on] += q(scans[on, k])
            n[on] += 1
    old = np.where(n[:, None] > 0, old / np.maximum(n, 1)[:, None], new)
    return np.c_[new, old, new - old]


SHRINK = (3.0, 30.0, 300.0, 3000.0)


def additions(scans, have, y, w, base, day, way, fold, apart, folds=5, log=print):
    """What the model adds to path 1's log odds, each row by a model that hasn't learned within 3 days of its fold."""
    names = sorted(set(day))
    f = np.array([fold(d) for d in day])
    may = {k: np.isin(day, [d for d in names if apart(d, k)]) for k in range(folds)}
    out = np.zeros(len(y))
    for k in range(folds):
        test = f == k
        if not test.any():
            continue
        score = np.zeros(len(SHRINK))
        for h in range(folds):
            if h == k:
                continue
            a, b = may[k] & may[h], may[k] & (f == h)
            if not a.any() or not b.any():
                continue
            q = Squeeze(scans[a, 0])
            xa, xb = inputs(q, scans[a], have[a], way), inputs(q, scans[b], have[b], way)
            for i, c in enumerate(SHRINK):
                score[i] += loss(xb, y[b], w[b], base[b], logit_fit(xa, y[a], w[a], base[a], c)) * w[b].sum()
        c = SHRINK[int(np.argmin(score))]
        a = may[k]
        q = Squeeze(scans[a, 0])
        out[test] = inputs(q, scans[test], have[test], way) @ logit_fit(inputs(q, scans[a], have[a], way), y[a], w[a], base[a], c)[:-1]
        log(way, "fold", k, "learned from", int(a.sum()), "rows, shrink", c)
    return out
