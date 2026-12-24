"""
The final rules (FINAL-RULES.md) as a program: every condition, then yes, no or undecided.
Every range that decides is from drawing whole spells again (2,000 times), and it's the one that is printed.

  python final.py <signs.parquet> <rivals.parquet> <read.csv>             the verdict; read.csv: n,i,one,two, the blind readings of every real swirl
  python final.py <signs.parquet> <rivals.parquet> <read.csv> redraw N [size]   how often whole spells drawn again would pass (size times as many; calculated ranges, for speed)
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import clogit
from main import BAR, BASE, NAME, SIGNS, fake, first, go, hidden

SCALE = {"deep": (4.008, 2.322), "kdp": (2.570, 1.080)}  # mean and SD of the real other swirls on the open days; not changed on the closed days
SIGNS["both"], NAME["both"] = 1, "height and rain core taken together"
PEOPLE = 6334  # people within 10 km: the middle value of tornado swirls on the open days, as PLAN.md says; not changed on the closed days
DRAWS, FEWEST, NONE = 2000, 90, 1.35


def text(r):
    return f"{r['odds']:.2f} ({r['lo']:.2f} to {r['hi']:.2f}), {r['sets']} sets"


def conditions(d, s="both", fakes=100, draws=DRAWS):
    """The main number and the conditions beside it, each as (name, held, text)."""
    run = lambda q, terms=BASE: go(q, s, terms, draws=draws)  # noqa: E731
    m, t = run(d), d[d.tor].set_index("set")
    big = d[d.tor].spell.value_counts().index[0]
    out = [(f"1. the range above {BAR}, at least {FEWEST} sets", m["lo"] > BAR and m["sets"] >= FEWEST, text(m))]
    add = lambda name, r, least=1.0, rng=0.0: out.append((name, r["odds"] > least and r["lo"] > rng, text(r)))  # noqa: E731
    add("2. nothing accounted for, above 1", run(d, []))
    add("2. strength measured as shear, above 1", run(d, ["shear", "far"]))
    add("2. without the biggest spell, above 1", run(d[d.spell != big]))
    add("2. no warning out, above 1", run(d[d.warned == 0]))
    add("3. others within 3 m/s of its strength, at least 1.15", run(d[(d.vrot - d.set.map(t.vrot)).abs() <= 3]), BAR)
    r = run(d[d.people >= PEOPLE])
    out.append(("4. among many people, two thirds of the log odds", r["b"] >= 2 / 3 * m["b"], text(r)))
    add("5. the warning accounted for, range above 1.15", run(d, [*BASE, "warned"]), BAR, BAR)
    add("6. strength just before the tornado accounted for, at least 1.15, range above 1", run(d, [*BASE, "later"]), BAR, 1.0)
    f = [fake(d, s, k) for k in range(fakes)]
    b, e = np.median([k["b"] for k in f]), np.mean([k["se"] for k in f])
    lo = m["b"] - b - 1.96 * np.hypot((np.log(m["hi"]) - np.log(m["lo"])) / 3.92, e)
    out.append(("7. more than the wrong swirl, range of the difference above zero", lo > 0, f"fake {np.exp(b):.2f}, difference in log odds {m['b'] - b:+.2f}, from {lo:+.2f}"))
    wrong = {(who, what): 100 * (d[d.tor == t][c] == "false").mean() for who, c in (("reader 1", "one"), ("reader 2", "two")) for what, t in (("tornado swirls", True), ("others", False))}
    out.append(("8. at most 1 in 5 false swirls, both groups, both readers", max(wrong.values()) <= 20, ", ".join(f"{a} {b} {v:.0f}%" for (a, b), v in wrong.items())))
    add("9. a swirl of its own accounted for, at least 1.15, range above 1", run(d, [*BASE, "own"]), BAR, 1.0)
    return m, out


def verdict(m, c):
    if all(k[1] for k in c):
        return "YES"
    if m["sets"] < FEWEST:
        return "UNDECIDED"
    if m["hi"] < NONE:
        return "NO"
    return "UNDECIDED, but seen again" if m["lo"] > 1 and all(k[1] for k in c if k[0][0] in "789") else "UNDECIDED"


def load(signs, rivals, read):
    d = pd.read_parquet(signs)
    d["tor"] = d.tor.astype(bool)
    d = d.merge(pd.read_parquet(rivals).drop_duplicates(["set", "name"]), on=["set", "name"], how="left", validate="m:1")
    d = d.merge(pd.read_csv(read).rename(columns={"n": "set"})[["set", "i", "one", "two"]], on=["set", "i"], how="left", validate="1:1")
    says = {"swirl", "shearline", "false", "unsure"}
    assert set(d.one) <= says and set(d.two) <= says, "a swirl without a reading"
    d["own"] = ((d.one == "swirl").astype(float) + (d.two == "swirl")) / 2
    d["warned"] = d.warned.astype(float)
    d["both"] = sum((d[s] - m) / sd for s, (m, sd) in SCALE.items()) / 2
    d["spell"] = pd.factorize(d.spell)[0]
    return d


def again(a):
    d, k, size = a
    g = np.random.default_rng(k).integers(0, d.spell.max() + 1, int(size * (d.spell.max() + 1)))
    q = pd.concat([d[d.spell == s].assign(spell=i, set=lambda x: x.set + 100000 * i) for i, s in enumerate(g)])
    m, c = conditions(q, fakes=10, draws=0)
    return verdict(m, c), [k[1] for k in c]


if __name__ == "__main__":
    d = load(*sys.argv[1:4])
    if len(sys.argv) > 4:
        with Pool(4) as p:
            r = p.map(again, [(d, k, float(sys.argv[6]) if len(sys.argv) > 6 else 1) for k in range(int(sys.argv[5]))], chunksize=2)
        for v in ("YES", "UNDECIDED, but seen again", "UNDECIDED", "NO"):
            print(f"{100 * np.mean([q[0] == v for q in r]):3.0f}%  {v}")
        for j, c in enumerate(conditions(d, fakes=2, draws=0)[1]):
            print(f"    {100 * np.mean([q[1][j] for q in r]):3.0f}%  {c[0]}")
        sys.exit()
    print("sets", d.set.nunique(), "days", d.day.nunique(), "spells", d.spell.nunique())
    print("no height or no rain value:", ", ".join(f"{d[d.tor == t].both.isna().sum()} of {(d.tor == t).sum()} {w}" for t, w in ((True, "tornado swirls"), (False, "others"))))
    e = d[d.day < "2016"]
    print("of them 2013 to 2015, no rain value:", ", ".join(f"{e[e.tor == t].kdp.isna().sum()} of {(e.tor == t).sum()} {w}" for t, w in ((True, "tornado swirls"), (False, "others"))))
    m, c = conditions(d)
    print(f"\n{NAME['both'].upper()}: {verdict(m, c)}\n  main {text(m)}")
    for n, ok, t in c:
        print(f"  {'holds' if ok else 'FAILS'}  {n}: {t}")
    print("\nSHOWN, decides nothing")
    print("  readings alike:", f"{100 * (d.one == d.two).mean():.0f}%", "| swirl of its own, mean of the readers:", f"tornado swirls {100 * d[d.tor].own.mean():.0f}%, others {100 * d[~d.tor].own.mean():.0f}%")
    here = os.path.dirname(os.path.abspath(__file__))
    used = {x for f in ("closed-days", "closed-early-days") for x in open(f"{here}/{f}-used-elsewhere.txt").read().split()}
    y = d.day.str[:4].astype(int)
    for name, q in (
        ("both swirls of their own (one reader is enough)", d[d.own > 0]),
        ("tornado EF1 and more", d[d.set.isin(d[d.tor & (pd.to_numeric(d.ef, errors="coerce") >= 1)].set)]),
        ("only days no other test here has used", d[~d.day.isin(used)]),
        *((f"{a} to {b}", d[(y >= a) & (y <= b)]) for a, b in ((2013, 2015), (2016, 2020), (2021, 2025))),
    ):
        n = q.dropna(subset=["both"]).groupby("set").tor.agg(["sum", "size"])
        k = ((n["sum"] == 1) & (n["size"] > 1)).sum()
        if k >= 40 or name.startswith("both swirls"):
            print(f"  {name}: {text(go(q, 'both', draws=DRAWS))}")
        else:
            print(f"  {name}: only {k} sets, not shown")
    for q in (0.1, 0.2, 0.3):
        print(f"  {int(q * 100)}% of the others taken for unfound tornadoes: {np.exp(np.mean([hidden(d, 'both', q, k)['b'] for k in range(5)])):.2f}")
    print("  own by itself, strength and distance accounted for:", text(go(d, "own", draws=DRAWS)))
    f = first(d, "both")
    print("  the tornado's swirl comes first in 100 sets:", ", ".join(f"{k} {v:.0f}" for k, v in f.items()), f"| in the other {100 - f['strength']:.0f} the strongest swirl was NOT the one")
    for s in ("deep", "kdp"):
        print(f"  {NAME[s]} by itself: {text(go(d, s, draws=DRAWS))}; with own accounted for {text(go(d, s, [*BASE, 'own'], draws=DRAWS))}; with the other sign too {text(go(d, s, [*BASE, 'kdp' if s == 'deep' else 'deep'], draws=DRAWS))}")
