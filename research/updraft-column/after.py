"""
Added after the result; decides nothing.  python after.py <tables> [ideas]

1. The column of another storm of the SAME day with about the same liquid water: if it brings as much, the column only says what kind of day it is.
2. The melting level's height beside the rival, and small trees in place of the lines.
3. In plain numbers: how many calls there are at 10 false alarms on 100, and how many are right.
"""
import json
import sys

import numpy as np

import count as C


def same_day(q, seed):
    r = np.random.default_rng(seed)
    out = q.copy()
    for _, g in q.groupby("day"):
        i, v = g.index.to_numpy(), g.vild.fillna(0).to_numpy()
        ids = g.id.to_numpy()
        for a, x, who in zip(i, v, ids):
            c = np.flatnonzero((ids != who) & (np.abs(v - x) <= 0.3))
            if len(c):
                out.loc[a, C.COLUMN + ["area"]] = q.loc[i[r.choice(c)], C.COLUMN + ["area"]].to_numpy()
            else:
                out.loc[a, "lost"] = 1
    return out


class Trees:
    def __init__(self, q, y, names):
        import lightgbm as lgb

        self.n = names
        self.m = [lgb.train({"objective": "binary", "learning_rate": 0.03, "num_leaves": 7, "min_child_samples": 100, "lambda_l2": 10, "feature_fraction": 0.7, "bagging_fraction": 0.7, "bagging_freq": 1, "verbose": -1, "seed": s, "num_threads": 1}, lgb.Dataset(q[names].to_numpy(float), y), 200) for s in range(3)]

    def __call__(self, q):
        return np.mean([m.predict(q[self.n].to_numpy(float), raw_score=True) for m in self.m], 0)


if __name__ == "__main__":
    C.weights.__defaults__ = (1, 2000)
    first, second = (open(f"{C.HERE}/days-{k}.txt").read().split() for k in ("first", "second"))
    a, b = C.load(sys.argv[1], first), C.load(sys.argv[1], second)
    for k in sys.argv[2] if len(sys.argv) > 2 else "ABCD":
        ya, yb = C.stronger(a, k), C.stronger(b, k)
        l, t = a[a.seen & np.isfinite(ya)], b[b.seen & np.isfinite(yb)]
        yl, yt = ya[l.index], yb[t.index]
        l, t = l.reset_index(drop=True), t.reset_index(drop=True)
        full = C.RIVAL + C.COLUMN
        rival, column = C.Line(l, yl, C.RIVAL)(t), C.Line(l, yl, full)(t)
        say = lambda name, x, y: print(f"  {name}: {y['rival']} → {y['column']}, more {y['more']} {y['range']}" + (f"; more than the fake {y['more than the fake']}" if "fake" in y else ""))
        print(k)
        sl, st = same_day(l, 7).drop(columns="lost", errors="ignore"), same_day(t, 8)
        there = ~(st["lost"] == 1).to_numpy() if "lost" in st else np.ones(len(t), bool)
        say("1. a same-day storm's column (fake)", 0, C.judged(t[there].reset_index(drop=True), yt[there], {"rival": rival[there], "column": C.Line(sl, yl, full)(st)[there]}))
        say("   the real one on the same rows", 0, C.judged(t[there].reset_index(drop=True), yt[there], {"rival": rival[there], "column": column[there], "fake": C.Line(sl, yl, full)(st)[there]}))
        lh, th = (x.assign(height=x.height.fillna(x.height.median())) for x in (l, t))
        say("2. the rival knows the height too", 0, C.judged(t, yt, {"rival": C.Line(lh, yl, C.RIVAL + ["height"])(th), "column": C.Line(lh, yl, full + ["height"])(th)}))
        say("   small trees", 0, C.judged(t, yt, {"rival": Trees(l, yl, C.RIVAL)(t), "column": Trees(l, yl, full)(t)}))
        for n, s in (("rival", rival), ("with the column", column)):
            o = np.argsort(-s, kind="stable")
            m = (np.cumsum(1 - yt[o]) <= 0.1 * (1 - yt).sum()).sum()
            print(f"  3. {n}: {m} calls, {int(yt[o][:m].sum())} right = {100 * yt[o][:m].mean():.0f} of 100; without any choice {100 * yt.mean():.0f} of 100 get stronger")
