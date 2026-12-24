"""
The calculation of PLAN.md on a sign table (signs.py) with people and warnings (rivals.py).

  python main.py <signs.parquet> [rivals.parquet]
"""
import sys

import numpy as np
import pandas as pd
from scipy.stats import norm

import clogit

SIGNS = {"wide": -1, "deep": 1, "cross": 1, "kdp": 1}  # the direction written down beforehand
NAME = {"wide": "narrow", "deep": "deep", "cross": "shear across the front", "kdp": "heavy rain core"}
BAR, BASE = 1.15, ["vrot", "far"]


def holm(p):
    p, o = np.asarray(p), np.argsort(p)
    q = np.empty(len(p))
    q[o] = np.minimum(1, np.maximum.accumulate(p[o] * np.arange(len(p), 0, -1)))
    return q


def go(d, sign, terms=BASE, draws=0):
    """Odds in the direction written down, and p (two-sided) against 1.15."""
    r = clogit.odds(d.assign(**{sign: SIGNS.get(sign, 1) * d[sign].astype(float)}), sign, terms, draws=draws)
    z = (r["b"] - np.log(BAR)) / r["se"]
    r["bar"] = 2 * norm.sf(z) if z > 0 else 1.0
    return r


def say(name, r):
    print(f"  {name:46s} {r['odds']:.2f} ({r['lo']:.2f} to {r['hi']:.2f})  sets {r['sets']}  p {r['p']:.3g}  p against {BAR} {r['bar']:.3g}", flush=True)


def fake(d, sign, seed, terms=BASE):
    """The tornado's swirl is taken out; one of the others, drawn at random, is called the tornado."""
    q = d[~d.tor].reset_index(drop=True)
    k = pd.Series(np.random.default_rng(seed).random(len(q)))
    q["tor"] = k == k.groupby(q.set).transform("max")
    return go(q, sign, terms)


def hidden(d, sign, share, seed):
    """A share of the others taken for unfound tornadoes, the likelier the more they look like one, and left out."""
    q, rnd = d.reset_index(drop=True), np.random.default_rng(seed)
    r = go(q, sign)
    s = SIGNS[sign] * q[sign]
    e = r["b"] * (s - s.mean()) / s.std() + 0.8 * (q.vrot - q.vrot.mean()) / q.vrot.std() + rnd.gumbel(0, 1, len(q))
    e = e.where(~q.tor, -np.inf).fillna(-np.inf)
    out = e.rank(ascending=False) <= share * (~q.tor).sum()
    return go(q[~out], sign)


def first(d, sign, terms=BASE, more=()):
    """In how many of 100 sets is the tornado's swirl first: by strength alone, by strength and the sign (and more signs)? Left-out spells only."""
    q = d.assign(**{sign: SIGNS[sign] * d[sign]}).dropna(subset=[sign, *more])
    q, X, y, s = clogit.ready(q, sign, [*more, *terms])
    fold = np.random.default_rng(1).permutation(q.spell.max() + 1)[q.spell.to_numpy()] % 10
    got = {}
    for name, c in (("strength", slice(1 + len(more), None)), ("with the sign", slice(None))):
        e = np.empty(len(q))
        for k in range(10):
            m = fold != k
            e[~m] = X[~m][:, c] @ clogit.fit(X[m][:, c], y[m], pd.factorize(s[m])[0])[0]
        got[name] = 100 * (pd.Series(e).groupby(s).transform("max").to_numpy() == e)[y].mean()
    got["by chance"] = 100 * (1 / np.bincount(s)).mean()
    return got


if __name__ == "__main__":
    d = pd.read_parquet(sys.argv[1])
    d["tor"] = d.tor.astype(bool)
    if len(sys.argv) > 2:
        d = d.merge(pd.read_parquet(sys.argv[2]).drop_duplicates(["set", "name"]), on=["set", "name"], how="left", validate="m:1")
        d["warned"] = d.warned.astype(float)
    print("sets", d.set.nunique(), "days", d.day.nunique(), "spells", d.spell.nunique(), "swirls", len(d))
    big = d[d.tor].spell.value_counts().index[0]
    r = {s: go(d, s, draws=1000) for s in SIGNS}
    h = holm([r[s]["bar"] for s in SIGNS])
    print("the yardstick: strength")
    say("strength, distance accounted for", go(d, "vrot", ["far"]))
    for s, p in zip(SIGNS, h):
        print(f"\n{NAME[s]}, odds for one SD, Holm against {BAR}: p {p:.3g}")
        say("MAIN: strength and distance accounted for", r[s])
        say("nothing accounted for", go(d, s, []))
        say("strength as shear", go(d, s, ["shear", "far"]))
        say("without the biggest spell", go(d[d.spell != big], s))
        own = d[d.tor].set_index("set").vrot
        say("others within 3 m/s of its strength", go(d[(d.vrot - d.set.map(own)).abs() <= 3], s))
        say("tornado EF1 and more", go(d[d.set.isin(d[d.tor & (pd.to_numeric(d.ef, errors='coerce') >= 1)].set)], s))
        y = d.day.str[:4].astype(int)
        say("2016 to 2020", go(d[y <= 2020], s))
        say("2021 to 2025", go(d[y > 2020], s))
        for q in (0.1, 0.2, 0.3):
            f = [hidden(d, s, q, k) for k in range(5)]
            print(f"  {int(q * 100)}% of the others taken for unfound tornadoes    {np.exp(np.mean([k['b'] for k in f])):.2f}")
        f = [fake(d, s, k) for k in range(200)]
        b, n = np.array([k["b"] for k in f]), np.mean([k["se"] for k in f])
        print(f"  FAKE wrong swirl, middle of 200 draws          {np.exp(np.median(b)):.2f}  below 5% in {100 * np.mean([k['p'] < .05 for k in f]):.0f}% | main minus fake (log odds) {r[s]['b'] - np.median(b):+.2f}, range {r[s]['b'] - np.median(b) - 1.96 * np.hypot(r[s]['se'], n):+.2f} to {r[s]['b'] - np.median(b) + 1.96 * np.hypot(r[s]['se'], n):+.2f}")
        if "warned" in d:
            say("inside a warning at zero accounted for", go(d, s, [*BASE, "warned"]))
            t = d[d.tor].set_index("set")
            m = t.people.median()
            say("many people around, both sides", go(d[(d.people >= m)], s))
            say("few people around, both sides", go(d[(d.people < m)], s))
            say("no warning out at zero, both sides", go(d[d.warned == 0], s))
        print("  first of its set, in 100:", {k: round(v) for k, v in first(d, s).items()})
    if "warned" in d:
        print("\ninside a tornado warning at zero: tornado swirls", round(100 * d[d.tor].warned.mean()), "% others", round(100 * d[~d.tor].warned.mean()), "%")
        say("the warning by itself", go(d, "warned", []))
        say("the warning, strength and distance", go(d, "warned"))
