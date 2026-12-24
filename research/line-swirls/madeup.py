"""
The calculation of the main run on made-up data: does it find an effect that's there, stay quiet when there's none, and what
do a measuring error and wrong labels do to it? No real sign is used.

  python madeup.py [rounds] [sets.parquet with set, spell, name, tor]      without a file: assumed sets (see below)
"""
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
from scipy.stats import norm

import clogit

BAR = 1.15  # PLAN.md: a sign must beat this, not 1


def shape(rnd, sets, per=2.5, spells=0.45):
    """Assumed: 1 + Poisson(per - 1) other swirls in a set, `spells` spells for each set, unevenly filled."""
    w = rnd.pareto(1.5, max(8, int(sets * spells))) + 1
    sp = np.sort(rnd.choice(len(w), sets, p=w / w.sum()))
    n = 2 + rnd.poisson(per - 1, sets)
    s = np.repeat(np.arange(sets), n)
    return pd.DataFrame(dict(set=s, spell=sp[s], name=np.arange(len(s))))


def once(a):
    d, sets, effect, seed, noise, hidden, wrong = a
    rnd = np.random.default_rng(seed)
    d = shape(rnd, sets) if d is None else d[["set", "spell", "name"]].reset_index(drop=True)
    n = len(d)
    far = rnd.uniform(15, 100, n)
    level = rnd.normal(0, 0.7, d.spell.max() + 1)[d.spell]
    rot = rnd.normal(0, 1, n) + level
    own = rnd.normal(0, 1, n)
    sign = 0.5 * rot + 0.4 * (far - 57) / 25 + own  # driven by the strength and by the distance, and something of its own
    chance = 0.9 * rot + np.log(effect) * own
    d["key"] = chance + rnd.gumbel(0, 1, n)
    d["tor"] = d.key == d.groupby("set").key.transform("max")
    # Hidden: another swirl of the set made a tornado too that nobody found; it stands among the others and looks like one.
    # The tornado's label itself is on the wrong swirl in `wrong` of the sets.
    second = d.key == d.key.where(~d.tor).groupby(d.set).transform("max")
    hide = second & (rnd.random(n) < hidden)
    sign, rot = np.where(hide, sign + np.log(effect) * 1.0, sign), np.where(hide, rot + 0.9, rot)
    bad = pd.Series(rnd.random(d.set.max() + 1) < wrong)[d.set].to_numpy()
    r = pd.Series(rnd.random(n))
    d["tor"] = np.where(bad, r == r.groupby(d.set).transform("max"), d.tor)
    d["rot"], d["far"], d["sign"] = rot + rnd.normal(0, noise, n), far, sign
    full, bare = clogit.odds(d, "sign", ["rot", "far"]), clogit.odds(d, "sign")
    return full["b"], full["se"], full["p"], bare["b"], bare["p"]


def table(p, d, sets, rounds):
    print(f"\n{sets} sets" if d is None else f"\nthe real sets: {d.set.nunique()} in {d.spell.nunique()} spells")
    for name, noise, hidden, wrong in (("ideal", 0, 0, 0), ("strength measured with 0.4 SD error", 0.4, 0, 0), ("the same, 20% hidden and 15% wrong labels", 0.4, 0.2, 0.15)):
        for eff in (1.0, 1.2, 1.35, 1.5, 1.65, 1.8, 2.0, 2.3):
            r = np.array(p.map(once, [(d, sets, eff, k, noise, hidden, wrong) for k in range(rounds)], chunksize=10))
            up = r[:, 0] > 0
            bar = lambda p: 100 * ((r[:, 0] - np.log(BAR)) / r[:, 1] > norm.isf(p / 2)).mean()  # noqa: E731
            no = 100 * (r[:, 0] + 1.96 * r[:, 1] < np.log(1.35)).mean()
            print(f"  {name:45s} true {eff:.2f}: found {np.exp(np.median(r[:, 0])):.2f} | p<.05 {100 * ((r[:, 2] < .05) & up).mean():3.0f}%  p<.0125 {100 * ((r[:, 2] < .0125) & up).mean():3.0f}% | without strength and distance {np.exp(np.median(r[:, 3])):.2f}, p<.0125 {100 * ((r[:, 4] < .0125) & (r[:, 3] > 0)).mean():3.0f}% | against {BAR}: p<.05 {bar(.05):3.0f}%  p<.0125 {bar(.0125):3.0f}% | a clear no {no:3.0f}%", flush=True)


if __name__ == "__main__":
    rounds = int(sys.argv[1]) if len(sys.argv) > 1 else 200
    d = pd.read_parquet(sys.argv[2]) if len(sys.argv) > 2 else None
    if d is not None:
        d["set"], d["spell"] = pd.factorize(d.set, sort=True)[0], pd.factorize(d.spell)[0]
        d = d.sort_values("set")
    with Pool(3) as p:
        for n in (100, 200, 400) if d is None else (0,):
            table(p, d, n, rounds)
