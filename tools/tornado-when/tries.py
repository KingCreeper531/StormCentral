"""The tries of ROUNDS.md on the choosing days."""
import datetime as dt
import sys
from concurrent.futures import ProcessPoolExecutor

import lightgbm as lgb
import numpy as np
import pandas as pd

import common as C

J = C.J
LEVEL = 0.3374  # today's level at 2.7 marks a day (step 0), for "half the level" and "today's rule last spoke"
lab = lambda x: np.log(x / (1 - x))
fold = lambda day: dt.date.fromisoformat(day).toordinal() // 14 % 5
apart = lambda day, f: all(fold(str(dt.date.fromisoformat(day) + dt.timedelta(days=k))) != f for k in range(-3, 4))
COURSE = ["now", "max10", "max30", "max60", "mean10", "mean30", "mean60", "change", "step", "since_top", "known_for", "above30", "other", "others", "since_mark", "net_age", "km_radar", "speed"]
PLACE = ["km_radar", "speed", "east", "north", "known_for", "map"]


def course(g):
    """One day's rows (at at_tornado), sorted by storm and time. Everything from rows at or before each row's own time."""
    g = g.sort_values(["storm", "t"], kind="stable").reset_index(drop=True)
    t, s, z, sc = g.t.to_numpy(), g.storm.to_numpy(), lab(g.score.to_numpy()), g.score.to_numpy()
    lat, lon = g.lat.to_numpy(), g.lon.to_numpy()
    q = J.table(g)
    said = {}
    for i in J.marks(q, LEVEL):
        said.setdefault(q[6][i], []).append(q[0][i])
    order = np.argsort(t, kind="stable")
    ts = t[order]
    f = np.full((len(g), 15), np.nan)
    first = {}
    for i in range(len(g)):
        a = first.setdefault(s[i], i)
        j = np.arange(a, i + 1)
        ago = t[i] - t[j]
        for c, w in enumerate((600, 1800, 3600)):
            v = z[j[ago <= w]]
            f[i, 1 + c], f[i, 4 + c] = v.max(), v.mean()
        old = z[j[(ago >= 300) & (ago <= 900)]]
        f[i, 7] = z[i] - old.mean() if len(old) else np.nan
        f[i, 8] = z[i] - z[i - 1] if i > a else np.nan
        k = j[ago <= 3600]
        f[i, 9] = (t[i] - t[k[np.argmax(z[k])]]) / 60
        f[i, 10] = (t[i] - t[a]) / 60
        f[i, 11] = (sc[j[ago <= 1800]] >= LEVEL / 2).mean()
        near = order[np.searchsorted(ts, t[i] - 600) : np.searchsorted(ts, t[i], side="right")]
        near = near[s[near] != s[i]]
        near = near[np.hypot((lat[near] - lat[i]) * J.KM, (lon[near] - lon[i]) * J.KM * np.cos(np.radians(lat[i]))) <= 40]
        f[i, 12] = z[near].max() if len(near) else -7
        f[i, 13] = len(set(s[near[sc[near] >= LEVEL / 2]].tolist()))
        m = [x for x in said.get(str(s[i]), []) if x < t[i]]
        f[i, 14] = (t[i] - m[-1]) / 60 if m else np.nan
    f[:, 0] = z
    for c, n in enumerate(COURSE[:15]):
        g[n] = f[:, c]
    g["speed"] = np.hypot(g.east, g.north)
    g["map"] = g.net_place - g.net
    return g


def truths(a):
    """Course, and what is only known later (`y_`): never an input."""
    day, g, tor = a
    g = course(g)
    p, q = J.path(tor), tuple(g[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north"))
    y = np.array([bool(J.right(q, i, p)) for i in range(len(g))])
    later, t, s = np.zeros(len(g), bool), q[0], g.storm.to_numpy()
    ahead, side = np.full((2, len(g)), np.nan)
    for i in range(len(g)):
        j = i + 1
        while j < len(g) and s[j] == s[i] and t[j] < t[i] + 240:
            j += 1
        later[i] = j < len(g) and s[j] == s[i] and t[j] <= t[i] + 720 and y[j]
        a, b = np.searchsorted(p[0], t[i] - J.BEFORE), np.searchsorted(p[0], t[i] + J.AFTER, side="right")
        if a < b:
            w = p[0][a:b] - t[i]
            n = (p[1][a:b] - q[1][i]) * J.KM - q[4][i] * w / 1000
            e = (p[2][a:b] - q[2][i]) * J.KM * np.cos(np.radians(q[1][i])) - q[3][i] * w / 1000
            k, v = np.argmin(np.hypot(e, n)), np.hypot(q[3][i], q[4][i])
            if np.hypot(e[k], n[k]) <= 20 and v > 1:
                ue, un = q[3][i] / v, q[4][i] / v
                ahead[i], side[i] = ue * e[k] + un * n[k], un * e[k] - ue * n[k]
    return g.assign(y_now=y, y_later=later, y_ahead=ahead, y_side=side)


def tree(x, y, goal="binary"):
    p = {"objective": goal, "num_leaves": 7, "min_child_samples": 300, "learning_rate": 0.03, "lambda_l2": 20.0, "verbose": -1, "num_threads": 4, "seed": 1, "deterministic": True}
    return lgb.train(p, lgb.Dataset(x, np.asarray(y, float)), 200)


def line(x, y):
    from sklearn.linear_model import LogisticRegression

    mid = np.nan_to_num(np.nanmedian(x, 0))
    fill = lambda a: np.where(np.isnan(a), mid, a)
    m, s = fill(x).mean(0), np.maximum(fill(x).std(0), 1e-6)
    lr = LogisticRegression(C=0.05, max_iter=500).fit((fill(x) - m) / s, y)
    return lambda a: lr.predict_proba((fill(a) - m) / s)[:, 1]


def in_folds(d, learn, make):
    """make(rows to learn from) → function(rows) → array; every day scored without its fold and 3 days around."""
    out = None
    f_ = d.day.map({x: fold(x) for x in d.day.unique()}).to_numpy()
    for f in range(5):
        ok = d.day.map({x: apart(x, f) for x in d.day.unique()}).to_numpy() & learn
        r = np.asarray(make(d[ok])(d[f_ == f]))
        out = np.full((len(d), *r.shape[1:]), np.nan) if out is None else out
        out[f_ == f] = r
    return out


def count(d, tor, ds, a_day=C.A_DAY):
    """Right marks and marks a day at the same number of marks (between two levels as the judge does)."""
    Q = {k: J.table(g) for k, g in d.groupby("day")}
    P = {k: J.path(tor[k]) for k in Q}

    def at(h):
        n = np.zeros((2, len(ds)))
        for c, k in enumerate(ds):
            if k in Q:
                m = [i for i in J.marks(Q[k], h) if C.inside(k, Q[k][0][i])]
                n[:, c] = len(m), sum(bool(J.right(Q[k], i, P[k])) for i in m)
        return n

    goal = a_day * len(ds)
    lo, hi = 1e-4, 0.9999
    for _ in range(16):
        mid = (lo * hi) ** 0.5
        lo, hi = (mid, hi) if at(mid)[0].sum() > goal else (lo, mid)
    a, b = at(lo), at(hi)
    f = 0 if a[0].sum() == b[0].sum() else (a[0].sum() - goal) / (a[0].sum() - b[0].sum())
    return a * (1 - f) + b * f


def draws(ds, n=10_000):
    b = np.array([pd.Timestamp(x).toordinal() // J.BLOCK_DAYS for x in ds])
    names, which = np.unique(b, return_inverse=True)
    return np.random.default_rng(1).multinomial(len(names), np.full(len(names), 1 / len(names)), n)[:, which].astype(float)


def versions(d):
    x = lambda q, c=COURSE: q[c].to_numpy(float)
    learn = (d.score >= 0.02).to_numpy()
    out = {"today": d}
    out["1 line"] = d.assign(score=in_folds(d, learn, lambda l: (lambda m: lambda q: m(x(q)))(line(x(l), l.y_now))))
    now = in_folds(d, learn, lambda l: (lambda m: lambda q: m.predict(x(q)))(tree(x(l), l.y_now)))
    later = in_folds(d, learn, lambda l: (lambda m: lambda q: m.predict(x(q)))(tree(x(l), l.y_later)))
    out["2 trees"] = d.assign(score=now)
    out["3 now or later"] = d.assign(score=np.where(now >= later, now, 1e-6))
    near = ((d.score >= 0.1) & d.y_ahead.notna()).to_numpy()
    sh = [np.clip(in_folds(d, near, lambda l: (lambda m: lambda q: m.predict(x(q, PLACE)))(tree(x(l, PLACE), l[c], "l2"))), -5, 5) for c in ("y_ahead", "y_side")]
    out["4 place"] = J.at_tornado(d, behind=-sh[0], right=sh[1])
    out["5 line and place"] = out["4 place"].assign(score=out["1 line"].score)
    return out


if __name__ == "__main__":
    ds = C.days()
    tor = C.tornadoes(ds)
    raw = J.at_tornado(C.rows(ds))
    with ProcessPoolExecutor(4) as ex:
        d = pd.concat(ex.map(truths, [(k, g, tor[k]) for k, g in raw.groupby("day")]), ignore_index=True)
    v = versions(d)
    with ProcessPoolExecutor(4) as ex:
        n = dict(zip(v, ex.map(count, v.values(), [tor] * len(v), [ds] * len(v))))
    w = draws(ds)
    size = np.array([sum(q["day"] == k for q in tor[k]) for k in ds])
    rest = np.ones(len(ds))
    rest[np.argsort(-size)[:3]] = 0
    for k, a in n.items():
        e = a[1] - n["today"][1]
        r = np.percentile(w @ e, [0.5, 5, 95, 99.5])
        print(f"{k:15s} marks {a[0].sum():.1f}  right {a[1].sum():.1f}  difference {e.sum():+.1f}  90% {r[1]:.1f} to {r[2]:.1f}  99% {r[0]:.1f} to {r[3]:.1f}  without the three biggest days {(e * rest).sum():+.1f}")
