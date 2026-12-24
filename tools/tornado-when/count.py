"""
The one count (ROUNDS.md): today's rule against the learned place, same chances, same number of marks.

  python count.py            a rehearsal on the 140 choosing days, learned in folds on them
  OPEN_COUNT=1 python count.py   once: learned in folds on all 420 days, counted on the 280 others
"""
import os
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd

import common as C
import tries as T

J = C.J
RATES = (0.7, 1.4, 2.7, 5, 8)


def shifted(d, near=None, names=T.PLACE):
    """Learned shift in km, ahead and to the right of at_tornado's place, each day without its fold and 3 days around."""
    near = (((d.score >= 0.1) if near is None else near) & d.y_ahead.notna()).to_numpy()
    x = lambda q: q[names].to_numpy(float)
    sh = [np.clip(T.in_folds(d, near, lambda l: (lambda m: lambda q: m.predict(x(q)))(T.tree(x(l), l[c], "l2"))), -5, 5) for c in ("y_ahead", "y_side")]
    return sh


def counted(a):
    """Per rate: marks, right marks, early ones, per day; found tornadoes in all (between two levels as the judge does)."""
    import shapely

    d, tor, war, ds, rates = a
    Q = {k: J.table(g) for k, g in d.groupby("day")}
    P = {k: J.path(tor[k]) for k in Q}
    seen = {}

    def verdict(k, i):
        if (k, i) not in seen:
            q = Q[k]
            r = J.right(q, i, P[k])
            t = q[0][i]
            spots = [(q[2][i], q[1][i])] + [(tor[k][x]["lon"], tor[k][x]["lat"]) for x in r]
            free = bool(r) and not any(w["t0"] <= t < w["t1"] and any(shapely.contains_xy(w["area"], x, y) for x, y in spots) for w in war[k])
            seen[k, i] = r, free
        return seen[k, i]

    def at(h):
        n = np.zeros((4, len(ds)))
        for c, k in enumerate(ds):
            if k not in Q:
                continue
            found = set()
            for i in J.marks(Q[k], h):
                r, free = verdict(k, i)
                if C.inside(k, Q[k][0][i]):
                    n[:3, c] += 1, bool(r), free
                found |= {x for x in r if tor[k][x]["day"] == k}
            n[3, c] = len(found)
        return n

    out = {}
    top = np.unique(d.score.to_numpy())
    for rate in rates:
        goal, lo, hi = rate * len(ds), 0, len(top) - 1
        # The score's own values: ProbTor has only whole numbers.
        while hi - lo > 1:
            m = (lo + hi) // 2
            lo, hi = (m, hi) if at(top[m])[0].sum() > goal else (lo, m)
        a, b = at(top[lo]), at(top[hi])
        f = 0 if a[0].sum() == b[0].sum() else np.clip((a[0].sum() - goal) / (a[0].sum() - b[0].sum()), 0, 1)
        out[rate] = a * (1 - f) + b * f
    return out


def say(name, e, w, rest):
    r = np.percentile(w @ e, [0.5, 5, 95, 99.5])
    v = np.percentile(w @ (e * rest), [0.5, 5, 95, 99.5])
    print(f"  {name}: {e.sum():+.1f}  90% {r[1]:.1f} to {r[2]:.1f}  99% {r[0]:.1f} to {r[3]:.1f};  without the three biggest days {(e * rest).sum():+.1f}  90% {v[1]:.1f} to {v[2]:.1f}  99% {v[0]:.1f} to {v[3]:.1f}")


if __name__ == "__main__":
    chosen = C.days()
    ds = C.days("others") if os.environ.get("OPEN_COUNT") == "1" else chosen
    every = sorted(set(ds) | set(chosen))
    tor, war = C.tornadoes(every), C.warnings(every)
    raw = J.at_tornado(C.rows(every))
    with ProcessPoolExecutor(4) as ex:
        d = pd.concat(ex.map(T.truths, [(k, g, tor[k]) for k, g in raw.groupby("day")], chunksize=4), ignore_index=True)
    back, side = shifted(d)
    print(f"shift ahead {np.percentile(back, [5, 50, 95]).round(1)} km, right {np.percentile(side, [5, 50, 95]).round(1)} km (5, 50, 95 of 100 rows)")
    ptor = d.assign(score=d.probtor10.astype(float))
    ptor = ptor[ptor.score >= 2]
    move = lambda q: J.at_tornado(q, behind=-back[q.index], right=side[q.index])
    v = {"net-line today": d, "net-line, learned place": move(d), "ProbTor today": ptor, "ProbTor, learned place": move(ptor)}
    v = {k: q[q.day.isin(set(ds)) & (q.score >= (2 if "ProbTor" in k else 0.02))] for k, q in v.items()}
    with ProcessPoolExecutor(4) as ex:
        n = dict(zip(v, ex.map(counted, [(q, tor, war, ds, RATES) for q in v.values()])))
    size = np.array([sum(q["day"] == k for q in tor[k]) for k in ds])
    print(len(ds), "days,", size.sum(), "tornadoes; three biggest", [ds[i] for i in np.argsort(-size)[:3]])
    for k, r in n.items():
        print(f"{k:26s}" + "".join(f"  {a}: {x[1].sum():.0f} right, {x[2].sum():.0f} early, {x[3].sum():.0f} found of {x[0].sum():.0f} |" for a, x in r.items()))
    w, rest = T.draws(ds), np.ones(len(ds))
    rest[np.argsort(-size)[:3]] = 0
    for rate in RATES:
        print(f"at {rate} a day" + ("   <- the one number is the first line here" if rate == C.A_DAY else ""))
        g = lambda k, c=1: n[k][rate][c]
        say("right marks, learned place minus today", g("net-line, learned place") - g("net-line today"), w, rest)
        say("early right marks, the same", g("net-line, learned place", 2) - g("net-line today", 2), w, rest)
        say("ProbTor, learned place minus today", g("ProbTor, learned place") - g("ProbTor today"), w, rest)
        say("lead over ProbTor, both at the learned place", g("net-line, learned place") - g("ProbTor, learned place"), w, rest)
