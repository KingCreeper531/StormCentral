"""
The one final comparison (PLAN.md, "The final rules").

  python final.py open|closed [redrawings]
"""
import sys

import numpy as np
import pandas as pd

import analyze as A
import clogit as C
import sets
from where import WORK

# Middle and SD of small-hail storms on the open days, fixed.
MID, SD = dict(rot=11.1732, mincc=-0.9748), dict(rot=3.0811, mincc=0.0162)
B = A.BASE + A.TOOLS


def pair(s):
    z = lambda k, base: (s[k] - MID[base]) / SD[base]
    return s.assign(pair=(z("rot", "rot") + z("mincc", "mincc")) / 2, early=(z("rot_early", "rot") + z("mincc_early", "mincc")) / 2)


def load(part):
    """Real and fake sets of storms that had no hail report until 10 minutes before T."""
    t, _ = A.load(part)
    t["mincc_early"] *= -1
    o = pd.read_parquet(f"{WORK}/storms-{part}.parquet")
    o = sets.fit(o[o["first"] >= o.t - 600])
    t = pair(t)
    out = {k: s.merge(t, on="name") for k, s in (("real", sets.real(o)), ("stronger", sets.fakes(o, "mesh_t")), ("watched", sets.fakes(o, "people")))}
    return t, out | {"with earlier hail": pair(pd.read_parquet(f"{WORK}/sets-{part}.parquet").merge(t.drop(columns=["pair", "early"]), on="name"))}


if __name__ == "__main__":
    part, draws = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 1000
    t, d = load(part)
    S, F, W = d["real"], d["stronger"], d["watched"]
    if part == "closed":  # the fakes say nothing about giant hail, so those of the open days count too
        o = load("open")[1]
        up = 1000  # spells of the two parts are different ones
        F, W = (pd.concat([a, b.assign(spell=b.spell + up)]) for a, b in ((F, o["stronger"]), (W, o["watched"])))
    f = lambda d, k="pair", b=B, c=A.CURVE: C.odds(d, k, b, c)
    A.balance(t, dict(sets=S))
    err = A.error(t, S)
    b = A.boots([S, F], "pair", draws)
    q = lambda a: np.exp(np.nanquantile(a, [0.025, 0.975])).round(2)
    r, g, w = f(S), f(F), f(W, b=["cell_km", "age", "std"])
    x = C.simex(S, "pair", B, A.CURVE, err)
    big = S[S.tor].groupby("day").size().idxmax()
    n, e = f(S[S.day != big]), f(S, "early")
    print("\nMAIN NUMBER         ", A.line(r), "| redrawn", q(b[:, 0]))
    print("fake: just stronger ", A.line(g))
    print("real / fake         ", round(float(np.exp(r["b"] - g["b"])), 2), q(b[:, 0] - b[:, 1]))
    print("fake: just watched  ", A.line(w))
    print("tools' error out    ", A.line(x))
    print(f"without {big}  ", A.line(n))
    print("42 to 25 min only   ", A.line(e))
    rules = {"p below 0.05": r["p"] < 0.05 and r["b"] > 0, "1.25 or more": r["odds"] >= 1.25, "beats just stronger": np.nanquantile(b[:, 0] - b[:, 1], 0.025) > 0, "just watched shows nothing": w["lo"] <= 1, "1.25 or more without the tools' error": x["odds"] >= 1.25, "1.25 or more without the biggest day": n["odds"] >= 1.25}
    for k, v in rules.items():
        print("  ", "yes" if v else "NO ", k)
    print("RESULT:", "YES" if all(rules.values()) else "NO" if r["hi"] < 1.25 else "UNDECIDED")
    print("May be called a sign from more than 25 minutes before:", "yes" if e["lo"] > 1 else "NO, only from the last 25 to 10 minutes")
    if part == "open":
        print("(On the open days this is no result: the rules were built on them.)")
    print("\nBeside it, decides nothing")
    for k in ("rot", "mincc", "wide", "right"):
        print(f"  {k:18s}", A.line(f(S, k)))
    look = set(l.split()[0] for l in open(f"{A.HERE}/looked-at-days.txt"))
    # 2026: without the days on which only weather models were compared.
    look |= {l.split()[0] for l in open(f"{A.HERE}/looked-at-days-2026.txt") if l.split()[1] != "research/radar-map/models"}
    for k, s in (("with earlier hail", d["with earlier hail"]), ("days nobody used", S[~S.day.isin(look)]), ("without 2026", S[S.day < "2026"]), ("2.5 in or more", S[S.set.isin(S.name[S.tor & (S["size"] >= 2.5)])]), ("2 places or more", S[S.places >= 2]), ("45 to 90 km", S[S.cell_km.between(45, 90)])):
        print(f"  {k:18s}", A.line(f(s)))
    print("  without the tools ", A.line(f(S, b=A.BASE, c=())))
