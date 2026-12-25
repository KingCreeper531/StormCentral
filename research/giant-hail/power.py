"""
Made-up storms for the final rules: one hidden strength drives the hail, MESH, the spread and the pair, each with its own error
(after the fresh reader's null.py and null2.py, branch storm-twins, tools/reviews/giant-hail). `own`: what the pair knows
beyond strength. The fake by reported size follows strength only by `part` of what giant hail does, because small sizes are
guessed; on the open days MESH alone separates them by 1.68 against 2.93: about half on the log scale.

  python power.py [rounds] [sets] [fake sets]
"""
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import clogit as C

SEES = 0.5  # fixed from the open days: log 1.68 / log 2.93, rounded


def world(r, sets, spells):
    n = r.choice([1, 2, 3, 4], sets, p=[0.55, 0.25, 0.12, 0.08]) + 1
    s = np.repeat(np.arange(sets), n)
    return s, np.repeat(r.integers(0, spells, sets), n), r.normal(0, 1, len(s)), r.normal(0, 1, len(s))


def storms(r, w, link, slope, own):
    s, sp, h, e = w
    L = lambda k: k * h + np.sqrt(1 - k * k) * r.normal(0, 1, len(h))
    lp = min(link * 0.82, 1)
    d = pd.DataFrame(dict(set=s, spell=sp, name=np.arange(len(s)), mesh=L(link), std=L(link * 0.67), pair=lp * h + np.sqrt(1 - lp * lp) * e))
    g = pd.Series(slope * h + own * e + r.gumbel(size=len(h)))
    d["tor"] = (g == g.groupby(d.set).transform("max")).to_numpy()
    return d


def one(a):
    link, own, part, sets, fsets, seed = a
    r = np.random.default_rng(seed)
    slope = {0.9: 1.3, 0.8: 1.5, 0.7: 1.9}[link]
    d = storms(r, world(r, sets, int(sets * 0.54)), link, slope, own)
    f = storms(r, world(r, fsets, int(fsets * 0.47)), link, slope * part, 0)
    R, F = (C.odds(x, "pair", ["std"], ["mesh"]) for x in (d, f))
    m = [C.odds(x, "mesh")["odds"] for x in (d, f)]
    ok = R["b"] - 1.96 * R["se"] > 0 and R["odds"] >= 1.25
    beat = lambda c: R["b"] - c * F["b"] > 1.96 * np.hypot(R["se"], c * F["se"])
    return *m, R["odds"], F["odds"], ok, ok and beat(1), ok and beat(1 / SEES), R["b"] + 1.96 * R["se"] < np.log(1.25)


if __name__ == "__main__":
    a = [int(x) for x in sys.argv[1:]]
    rounds, sets, fsets = (a + [300, 148, 275][len(a):])
    print(rounds, "rounds,", sets, "sets,", fsets, "fake sets")
    print("link of the tools to strength, own effect | MESH alone: real, fake | pair beside tools: real, fake | in 100 rounds: range and 1.25 | beats the fake | beats it doubled | a clear no")
    with Pool(4) as p:
        for link in (0.9, 0.8, 0.7):
            for own in (0.0, 0.2, 0.35, 0.5, 0.8):
                x = np.array(p.map(one, [(link, own, 0.5, sets, fsets, i) for i in range(rounds)], chunksize=5), float)
                m, q = np.nanmedian(x, 0), 100 * x.mean(0)
                print(f"{link}, {own} | {m[0]:.2f} {m[1]:.2f} | {m[2]:.2f} {m[3]:.2f} | {q[4]:.0f} | {q[5]:.0f} | {q[6]:.0f} | {q[7]:.0f}", flush=True)
