"""
The final rules (FINAL-RULES.md) as a program: every condition, then yes, no or undecided for each sign.

  python final.py <signs.parquet with later> <rivals.parquet>            the verdict
  python final.py <signs.parquet with later> <rivals.parquet> redraw N   how often whole spells drawn again would pass, sign by sign
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import clogit
from main import BAR, BASE, NAME, SIGNS, fake, first, go, holm

TESTED = ("both",)  # one test: reaches higher and heavier rain core together. The single signs are only shown
SCALE = {"deep": (4.008, 2.322), "kdp": (2.570, 1.080)}  # mean and SD of the real other swirls on the open days; not changed on the closed days
SIGNS["both"], NAME["both"] = 1, "higher and heavier rain together"
PEOPLE = 6334  # people within 10 km: the middle value of tornado swirls on the open days, as PLAN.md says; not changed on the closed days


def conditions(d, s, fakes=100):
    """The main number and the conditions beside it, each as (name, held, text)."""
    m, t = go(d, s), d[d.tor].set_index("set")
    big = d[d.tor].spell.value_counts().index[0]
    txt = lambda r: f"{r['odds']:.2f} ({r['lo']:.2f} to {r['hi']:.2f}), {r['sets']} sets"  # noqa: E731
    out = []
    add = lambda name, r, low=1.0, rng=None: out.append((name, r["odds"] > low and (rng is None or r["lo"] > rng), txt(r)))  # noqa: E731
    add("nothing accounted for", go(d, s, []))
    add("strength measured as shear", go(d, s, ["shear", "far"]))
    add("without the biggest spell", go(d[d.spell != big], s))
    add("others within 3 m/s of its strength, at least 1.15", go(d[(d.vrot - d.set.map(t.vrot)).abs() <= 3], s), BAR)
    r = go(d[d.people >= PEOPLE], s)
    out.append(("among many people, two thirds of the log odds", r["b"] >= 2 / 3 * m["b"], txt(r)))
    add("no warning out", go(d[d.warned == 0], s))
    add("the warning accounted for, range above 1.15", go(d, s, [*BASE, "warned"]), BAR, BAR)
    add("strength just before the tornado accounted for, at least 1.15 and range above 1", go(d, s, [*BASE, "later"]), BAR, 1.0)
    f = [fake(d, s, k) for k in range(fakes)]
    b, e = np.median([k["b"] for k in f]), np.mean([k["se"] for k in f])
    lo = m["b"] - b - 1.96 * np.hypot(m["se"], e)
    out.append(("more than the wrong swirl, range of the difference above zero", lo > 0, f"fake {np.exp(b):.2f}, difference in log odds {m['b'] - b:+.2f}, from {lo:+.2f}"))
    return m, out


def verdict(d, fakes=100):
    got = {s: conditions(d, s, fakes) for s in TESTED}
    h = dict(zip(TESTED, holm([got[s][0]["bar"] for s in TESTED])))
    say = {}
    for s, (m, c) in got.items():
        yes = h[s] < 0.05 and all(k[1] for k in c) and m["sets"] >= 90
        again = m["lo"] > 1 and c[-1][1] and m["sets"] >= 90  # above 1 and more than the fake, but not all conditions
        say[s] = "YES" if yes else "NO" if m["hi"] < 1.35 and m["sets"] >= 90 else "UNDECIDED, but seen again" if again else "UNDECIDED"
    return got, h, say


def load(a, b):
    d = pd.read_parquet(a)
    d["tor"] = d.tor.astype(bool)
    d = d.merge(pd.read_parquet(b).drop_duplicates(["set", "name"]), on=["set", "name"], how="left", validate="m:1")
    d["warned"] = d.warned.astype(float)
    d["both"] = sum((d[s] - m) / sd for s, (m, sd) in SCALE.items()) / 2
    return d


def again(a):
    d, k = a
    g = np.random.default_rng(k).integers(0, d.spell.max() + 1, d.spell.max() + 1)
    q = pd.concat([d[d.spell == s].assign(spell=i, set=lambda x: x.set + 100000 * i) for i, s in enumerate(g)])
    got, h, say = verdict(q, 10)
    return [(s, say[s], h[s] < 0.05, [c[1] for c in got[s][1]]) for s in TESTED]


if __name__ == "__main__":
    d = load(*sys.argv[1:3])
    d["spell"] = pd.factorize(d.spell)[0]
    if len(sys.argv) > 3:
        with Pool(4) as p:
            r = p.map(again, [(d, k) for k in range(int(sys.argv[4]))], chunksize=2)
        names = [c[0] for c in conditions(d, TESTED[0], 2)[1]]
        for i, s in enumerate(TESTED):
            print(f"{NAME[s]}: YES in {100 * np.mean([q[i][1] == 'YES' for q in r]):.0f}%, passes the bar {100 * np.mean([q[i][2] for q in r]):.0f}%")
            for j, n in enumerate(names):
                print(f"    {100 * np.mean([q[i][3][j] for q in r]):3.0f}%  {n}")
        sys.exit()
    print("sets", d.set.nunique(), "days", d.day.nunique(), "spells", d.spell.nunique())
    got, h, say = verdict(d)
    for s, (m, c) in got.items():
        r = go(d, s, draws=2000)
        print(f"\n{NAME[s].upper()}: {say[s]}\n  main {m['odds']:.2f} ({r['lo']:.2f} to {r['hi']:.2f}, spells redrawn), {m['sets']} sets, against {BAR} p {m['bar']:.2g}, Holm {h[s]:.2g}")
        for n, ok, t in c:
            print(f"  {'holds' if ok else 'FAILS'}  {n}: {t}")
    print("\nSHOWN, decides nothing")
    used = set(open(f"{os.path.dirname(os.path.abspath(__file__))}/closed-days-used-elsewhere.txt").read().split())
    for s in TESTED:
        for name, q in (("tornado EF1 and more", d[d.set.isin(d[d.tor & (pd.to_numeric(d.ef, errors="coerce") >= 1)].set)]), ("only days no other test here has used", d[~d.day.isin(used)])):
            if len(q):
                r = go(q, s)
                print(f"  {NAME[s]}, {name}: {r['odds']:.2f} ({r['lo']:.2f} to {r['hi']:.2f}), {r['sets']} sets")
        print(f"  {NAME[s]}, tornado's swirl first in 100 sets:", {k: round(v) for k, v in first(d, s).items()})
    for s in ("deep", "kdp", "cross", "wide"):
        r = go(d, s, draws=2000)
        print(f"  {NAME[s]} by itself: {r['odds']:.2f} ({r['lo']:.2f} to {r['hi']:.2f}), {r['sets']} sets")
