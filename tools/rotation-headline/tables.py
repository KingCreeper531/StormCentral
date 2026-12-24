"""
Tables from count.py:   python tables.py <out folder> <list of days> [rule…]

Per 100 headlines at places no warning covers, how many came true; and which tornadoes a rule would lose. Ranges are 90%, days drawn again.
"""
import sys

import numpy as np
import pandas as pd

from rules import RULES

ALL = lambda q: np.ones(len(q), bool)
WINTER = lambda q: pd.to_datetime(q.day).dt.month.isin([11, 12, 1, 2, 3]).to_numpy()
PARTS = {
    "echo": {"under 40 dBZ": lambda q: q.dbz < 40, "40 to 44": lambda q: q.dbz.between(40, 44), "45 to 49": lambda q: q.dbz.between(45, 49), "50 to 54": lambda q: q.dbz.between(50, 54), "55 and more": lambda q: q.dbz >= 55},
    "top (radar's list, 1,000 ft)": {"under 10": lambda q: q.top < 10, "10 to 20": lambda q: q.top.between(10, 20, inclusive="left"), "20 to 30": lambda q: q.top.between(20, 30, inclusive="left"), "30 and more": lambda q: q.top >= 30},
    "rank": {"5": lambda q: q["rank"] == 5, "6 to 7": lambda q: q["rank"].between(6, 7), "8 to 9": lambda q: q["rank"].between(8, 9), "10 and more": lambda q: q["rank"] >= 10, "under 5 (TVS only)": lambda q: q["rank"] < 5},
    "speed": {"under 20 kt": lambda q: q.kt < 20, "20 to 39": lambda q: q.kt.between(20, 39), "40 to 59": lambda q: q.kt.between(40, 59), "60 and more": lambda q: q.kt >= 60},
    "signature": {"TVS": lambda q: q.tvs, "TVS, under 45 dBZ": lambda q: q.tvs & (q.dbz < 45), "TVS, 45 and more": lambda q: q.tvs & (q.dbz >= 45), "no TVS": lambda q: ~q.tvs},
    "warning at the storm itself": {"tornado": lambda q: q.warned_storm_to, "severe thunderstorm only": lambda q: q.warned_storm & ~q.warned_storm_to, "none": lambda q: ~q.warned_storm},
    "scans in a row with rotation": {"first": lambda q: q.scans == 1, "second": lambda q: q.scans == 2, "third and later": lambda q: q.scans >= 3},
    "distance from its radar": {"under 60 km": lambda q: q.km < 60, "60 to 120": lambda q: q.km.between(60, 119), "120 and more": lambda q: q.km >= 120},
    "weather": {"tropical storm near": lambda q: q.tropical, "top under 15, winter": lambda q: WINTER(q) & (q.top < 15), "all others": lambda q: ~q.tropical & ~(WINTER(q) & (q.top < 15))},
}  # fmt: skip
def rng(a, b, days, seed=0):
    """100 * sum(a)/sum(b) over days, with its range."""
    A, B = (np.bincount(days[0], x.astype(float), days[1]) for x in (a, b))
    d = np.random.default_rng(seed).integers(0, days[1], (2000, days[1]))
    n = B[d].sum(1)
    x = 100 * A[d].sum(1)[n > 0] / n[n > 0]
    return f"{100 * A.sum() / max(B.sum(), 1):5.1f} [{np.percentile(x, 5):4.1f} to {np.percentile(x, 95):4.1f}]" if B.sum() and len(x) else "    –"


def load(folder, ds, what):
    return pd.concat([pd.read_parquet(f"{folder}/{what}-{d}.parquet") for d in ds], ignore_index=True)


def coded(q, ds):
    return q.day.map({d: i for i, d in enumerate(ds)}).to_numpy(), len(ds)


def shares(q, ds, parts, of="place"):
    q = q[~q.covered]
    t, s, to, w = q[of + "_tornado"], q[of + "_severe"], q[of + "_to"], q[of + "_to"] | q[of + "_sv"]
    c = coded(q, ds)
    for name, f in parts.items():
        k = np.asarray(f(q), bool)
        print(f"  {name:42s}{k.sum():10d}   {rng(t & k, k, c):22s}{rng(s & k, k, c):22s}{rng(to & k, k, c):22s}{rng((t | s | w) & k, k, c):22s}{100 * (~(t | s | w))[k].mean():5.1f}")


def lost(z, ds, rules):
    """Tornadoes: told by the app beforehand while no warning covered the spot, and what is left of it with each rule."""
    one = z.drop_duplicates("id").reset_index(drop=True)
    c, every = coded(one, ds), np.ones(len(one))
    print(f"  {len(one)} tornadoes ({int((one.ef >= 2).sum())} EF2+); a tornado warning was in effect at the spot when it began: {rng(one.to_min.notna(), np.ones(len(one)), c)}")
    told = z[z["min"].notna() & ~z.covered.fillna(True).astype(bool)]
    told = told.assign(**{k: told[k].astype(bool) for k in ("tvs", "warned_storm", "warned_storm_to")})
    best = told.groupby("id").dbz.max()
    weak = one.id.map(best) < 45
    print(f"  the app told a rotation there beforehand, and the strongest echo of all those cells was under 45 dBZ: {rng(weak, np.ones(len(one)), c)} of all tornadoes")
    first0 = told.groupby("id")["min"].max()
    for name, f in rules.items():
        g = told[np.asarray(f(told), bool)] if len(told) else told
        first = one.id.map(g.groupby("id")["min"].max())
        had, warn = first.notna(), one.to_min.notna()
        base = one.id.map(first0)
        lose = base.notna() & ~had
        alone = lose & ~warn & ~one.any_min.notna()
        late = one.id.isin(g[g["min"] <= 30].id)
        print(f"  {name:42s} led before {rng(had, np.ones(len(one)), c)}; in the last 30 min {100 * late.mean():3.0f}; {first.median():4.0f} min ahead in the middle; lost {int(lose.sum()):3d} ({int((lose & (one.ef >= 2)).sum())} EF2+), of them without any warning when it began {int(alone.sum())}")


HEAD = f"  {'':42s}{'headlines':>10s}   {'tornado':22s}{'severe report':22s}{'tornado warning':22s}{'any of the three':22s}{'nothing at all'}"


def show(folder, ds, rules):
    by = {k: load(folder, ds, f"headlines-{list(RULES).index(k)}") for k in rules}
    z, q = load(folder, ds, "tornadoes"), by.get("today")
    if q is not None:
        print(f"\n==== {len(ds)} days, {len(q)} headlines ({len(q) / len(ds):.0f} a day in the country), {100 * q.covered.mean():.0f} of 100 at places a warning covers (left out below)")
        print(HEAD)
        shares(q, ds, {"all": ALL, "winter (Nov to Mar)": WINTER, "the other months": lambda x: ~WINTER(x), "told for the next 15 minutes": lambda x: x.eta < 15, "told for 45 to 60 minutes ahead": lambda x: x.eta >= 45})
        shares(q, ds, {"the storm itself, followed 30 minutes": ALL}, "storm")
        for name, p in PARTS.items():
            print(f" by {name}")
            shares(q, ds, p)
        for name, f in (("winter", WINTER), ("the other months", lambda x: ~WINTER(x))):
            print(f" by echo, {name}")
            shares(q[f(q)], ds, PARTS["echo"])
    print(" RULES: the headlines each makes, and what they are worth")
    print(HEAD)
    for k, h in by.items():
        shares(h, ds, {k: ALL})
    for name, f in (("winter", WINTER), ("the other months", lambda x: ~WINTER(x)), ("tropical", lambda x: x.tropical)):
        print(f" rules, {name}")
        for k, h in by.items():
            shares(h[f(h)], ds, {k: ALL})
    for name, f in (("all", ALL), ("winter", WINTER), ("tropical", lambda x: x.tropical.astype(bool))):
        print(f" tornadoes, {name}")
        if len(z) and np.any(f(z)):
            lost(z[f(z)], ds, {k: RULES[k] for k in rules})


if __name__ == "__main__":
    show(sys.argv[1], open(sys.argv[2]).read().split(), sys.argv[3:] or list(RULES))
