"""
Does a column separate places with a tornado in the next 30 minutes from the others, at the same chance of path 2?

  python gate.py <places folder> <columns folder> <list of days> <column>… [--score blend] [--least 0.01]

Of 100 pairs, one place with a tornado beginning 0 to 30 minutes later and one without, whose chances are nearly the same: in how
many has the first one the higher value? 50 says nothing. "any day": pairs from all days; "same day": both from one day.
Ranges are 90%, over blocks of 5 days drawn again. Rows with a tornado already on the ground are left out on both sides.
"""
import argparse
import glob

import numpy as np
import pandas as pd

import columns as C
import days as D


def read(places, folder, ds, names, score, least):
    q = C.table(places, ds)
    have = {f[-18:-8]: f for f in glob.glob(f"{folder}/*.parquet")}
    missing = set(ds) - D.NOT_YET - set(have)
    if missing:
        raise SystemExit(f"{len(missing)} of the days aren't there yet; nothing is counted on a part of them")
    q = q[q.day.isin(have) & ~q.day.isin(D.NOT_YET)]
    parts = [pd.read_parquet(have[d]).assign(day=d) for d in q.day.unique()]
    q = q.merge(pd.concat(parts), on=["day", "row"], how="left", validate="1:1")
    y = q.right & q.minutes_to_it.between(0, 30)
    q = q.assign(y=y)[(y | ~q.right) & (q[score] >= least)]
    p = q[score].clip(1e-4, 0.999)
    q["bin"] = np.floor(np.log(p / (1 - p)) / 0.3).astype(int)
    q["block"] = pd.to_datetime(q.day).map(lambda d: d.toordinal() // 5)
    return q.reset_index(drop=True)


class Pairs:
    def __init__(self, q, name, same):
        k = q[name].notna().to_numpy()
        q = q[k]
        s = q.groupby(["day", "bin"] if same else ["bin"]).ngroup().to_numpy()
        v = q[name].to_numpy(float)
        o = np.lexsort((v, s))
        self.y, self.s, v = q.y.to_numpy()[o], s[o], v[o]
        self.block, self.w = q.block.to_numpy()[o], q.stands_for.to_numpy(float)[o]
        self.tie = np.cumsum(np.r_[True, (self.s[1:] != self.s[:-1]) | (v[1:] != v[:-1])]) - 1
        self.tie_s = self.s[np.flatnonzero(np.r_[True, self.tie[1:] != self.tie[:-1]])]

    def auc(self, w):
        w = w * self.w
        a, b = np.bincount(self.tie, w * self.y), np.bincount(self.tie, w * ~self.y)
        n = np.bincount(self.tie_s, b)
        below = np.cumsum(b) - b - np.r_[0, np.cumsum(n)[:-1]][self.tie_s]
        ok = n[self.tie_s] > 0
        return 100 * (a * (below + b / 2) / np.maximum(n[self.tie_s], 1e-9))[ok].sum() / a[ok].sum()

    def range(self, draws=400, seed=0):
        blocks, who = np.unique(self.block, return_inverse=True)
        r = np.random.default_rng(seed)
        got = [self.auc(np.bincount(r.integers(0, len(blocks), len(blocks)), minlength=len(blocks))[who].astype(float)) for _ in range(draws)]
        return self.auc(np.ones(len(who))), *np.nanpercentile(got, [5, 95])


def show(q, names, title):
    print(f"\n{title}: {q.day.nunique()} days, {int(q.y.sum())} places with a tornado ahead on {q[q.y].day.nunique()} days, {int((~q.y).sum())} without")
    for n in names:
        line = f"  {n:14s}"
        for same in (False, True):
            p = Pairs(q, n, same)
            a, b, c = p.range()
            line += f"  {'same' if same else 'any'} day {a:5.1f} [{b:4.1f} to {c:4.1f}]"
        print(line, flush=True)


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("places"), a.add_argument("folder"), a.add_argument("days"), a.add_argument("names", nargs="+")
    a.add_argument("--score", default="blend"), a.add_argument("--least", type=float, default=0.01)
    a = a.parse_args()
    q = read(a.places, a.folder, open(a.days).read().split(), a.names, a.score, a.least)
    y = q[q.y]
    print("tornado rows with a profile within 100 km, begun at most 20 min before:", round(100 * y._near100.mean(), 1), "of 100; others", round(100 * q[~q.y]._near100.mean(), 1))
    print("with a usable one (150 km, 30 min):", round(100 * y._have.notna().mean(), 1), "; km at 10/50/90%", np.nanpercentile(y._have, [10, 50, 90]).round(), "; age in min", np.nanpercentile(y._age, [10, 50, 90]).round(1))
    show(q, a.names, "All")
    big = y.groupby("day").size().sort_values(ascending=False).index
    show(q[q.day != big[0]], a.names, f"Without the biggest day ({big[0]})")
    show(q[~q.day.isin(big[:3])], a.names, "Without the three biggest days")
