"""
The comparison (PLAN.md).  python analyze.py open [redrawings]
"""
import sys

import numpy as np
import pandas as pd
from scipy.stats import norm

import clogit as C
import sets
from where import HERE, WORK

SIGNS = {"wide": (1, "wide40"), "rot": (1, "rot_early"), "mincc": (-1, "lowcc"), "right": (1, "off")}  # way expected, second measure
SECOND = {"wide40": 1, "rot_early": 1, "lowcc": 1, "off": 1}
BASE, TOOLS, CURVE = ["cell_km", "lpeople", "age"], ["std"], ["mesh"]


def load(part):
    t = pd.read_parquet(f"{WORK}/used-{part}.parquet").drop(columns=["why", "spell", "day"])
    for f in ("signs", "air"):
        t = t.merge(pd.read_parquet(f"{WORK}/{f}-{part}.parquet").drop(columns=["why"], errors="ignore"), on="name", how="left", suffixes=("", "_" + f))
    t["lpeople"] = np.log10(t.people)
    for k, (way, _) in SIGNS.items():
        t[k] *= way
    d = {k: pd.read_parquet(f"{WORK}/{k}-{part}.parquet").merge(t, on="name") for k in ("sets", "fakes-mesh_t", "fakes-people")}
    return t, d


def fresh(s):
    """Only storms with no hail report at all until 10 minutes before T, giant and small alike; sets that still have both."""
    s = s[s["first"] >= s.t - 600]
    n = s.groupby("set").tor.agg(["sum", "size"])
    return s[s.set.isin(n.index[(n["sum"] == 1) & (n["size"] > 1)])]


def holm(p):
    o, m, out = np.argsort(p), 0, np.zeros(len(p))
    for i, k in enumerate(o):
        m = max(m, min(1, p[k] * (len(p) - i)))
        out[k] = m
    return out


def boots(ds, sign, draws, seed=1):
    """Log odds of the sign in several kinds of sets, with whole spells redrawn together."""
    P = []
    for d in ds:
        d, X, y, s = C.ready(d, sign, BASE + TOOLS, CURVE)
        P.append((X, y, s, d.spell[y].to_numpy()))
    sp = np.unique(np.concatenate([p[3] for p in P]))
    at = [np.searchsorted(sp, p[3]) for p in P]
    rnd, B = np.random.default_rng(seed), []
    for _ in range(draws):
        w = np.bincount(rnd.integers(0, len(sp), len(sp)), minlength=len(sp)).astype(float)
        B.append([C.fit(p[0], p[1], p[2], w[a])[0][0] for p, a in zip(P, at)])
    return np.array(B)


def line(r):
    return f"{r['odds']:.2f} ({r['lo']:.2f} to {r['hi']:.2f}), p {r['p']:.2g}, {r['sets']} sets, {r['spells']} spells"


def balance(t, d):
    s = d["sets"]
    s = s.assign(g=np.where(s.tor, "giant", "small")).drop_duplicates(["name"])
    print("\nMedians, and the share that couldn't be measured")
    for k in ("cell_km", "people", "age", "sun", "mesh", "std", *SIGNS, *SECOND, "volumes", "bias", "cape", "shear", "srh3"):
        a, b = (s[s.g == g][k] for g in ("giant", "small"))
        print(f"  {k:10s} giant {a.median():9.2f}  small {b.median():9.2f}   missing {100 * a.isna().mean():3.0f}% {100 * b.isna().mean():3.0f}%")


def error(t, s):
    """The tools' error from their two halves, against the spread between storms of one set."""
    out = {}
    for k in ("mesh", "std"):
        e = np.sqrt(np.nanvar(t[k + "_1"] - t[k + "_2"]) / 4)
        within = np.sqrt((s.groupby("set")[k].transform(lambda v: v - v.mean()) ** 2).sum() / max(1, s[k].notna().sum() - s.set.nunique()))
        out[k] = e
        print(f"  error of {k}: {e:.2f}, {e / within:.2f} of the difference between storms of one set")
    return out


if __name__ == "__main__":
    part, draws = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 300
    t, d = load(part)
    S, F, W = d["sets"], d["fakes-mesh_t"], d["fakes-people"]
    balance(t, d)
    err = error(t, S)
    main = {k: C.odds(S, k, BASE + TOOLS, CURVE) for k in SIGNS}
    adj = holm(np.array([main[k]["p"] for k in SIGNS]))
    print("\nThe tools alone (distance, people, age accounted for)")
    for k in ("mesh", "std"):
        print(f"  {k:6s}", line(C.odds(S, k, BASE)))
    for (k, (way, sec)), q in zip(SIGNS.items(), adj):
        B = boots([S, F], k, draws)
        fake = C.odds(F, k, BASE + TOOLS, CURVE)
        r = main[k]
        m = lambda a: np.exp(np.nanquantile(a, [0.025, 0.975])).round(2)
        print(f"\n== {k}")
        print("  without the tools ", line(C.odds(S, k, BASE)))
        print("  BESIDE THE TOOLS  ", line(r), f"| Holm {q:.2g} | redrawn {m(B[:, 0])}")
        print("  just stronger     ", line(fake), f"| redrawn {m(B[:, 1])}")
        print(f"  real / fake        {np.exp(r['b'] - fake['b']):.2f} {m(B[:, 0] - B[:, 1])}")
        print("  just watched      ", line(C.odds(W, k, BASE[:1] + BASE[2:] + TOOLS, CURVE)))
        x = C.simex(S, k, BASE + TOOLS, CURVE, err)
        print("  tools' error out  ", line(x))
        s2 = S.assign(**{sec: S[sec] * SECOND[sec]})
        print(f"  second: {sec:9s} ", line(C.odds(s2, sec, BASE + TOOLS, CURVE)))
        look = set(l.split()[0] for l in open(f"{HERE}/looked-at-days.txt"))
        big = S[S.tor].groupby("day").size().idxmax()
        strict = S[S.places >= 2]
        for n, q2, extra in (("without " + big, S[S.day != big], []), ("days nobody used", S[~S.day.isin(look)], []), ("2.5 in or more", S[S.set.isin(S.name[S.tor & (S["size"] >= 2.5)])], []), ("2 places or more", strict, []), ("45 to 90 km", S[S.cell_km.between(45, 90)], []), ("with the air", S, ["cape", "shear", "srh3"])):
            print(f"  {n:18s} ", line(C.odds(q2, k, BASE + TOOLS + extra, CURVE)))
        e = S[S.tor].set_index("name")
        o = S.set.map(e.lat), S.set.map(e.lon), S.set.map(e.t)
        km = np.hypot((S.lon - o[1]) * 111.2 * np.cos(np.radians(S.lat)), (S.lat - o[0]) * 111.2)
        print("  150 km and 1 hour  ", line(C.odds(S[(km <= 150) & ((S.t - o[2]).abs() <= 3600)], k, BASE + TOOLS, CURVE)))
