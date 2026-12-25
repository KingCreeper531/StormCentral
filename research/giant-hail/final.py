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
from where import WORK, check

# Middle and SD of small-hail storms on the open days, fixed. The pair's own SD too, so that 1.25 means the same everywhere.
MID, SD = dict(rot=11.1732, mincc=-0.9748), dict(rot=3.0811, mincc=0.0162)
PAIR_SD = 0.8209
C.UNIT |= dict(pair=(0.0, PAIR_SD), early=(0.0, PAIR_SD))
B, AIR = A.BASE + A.TOOLS, ["cape", "shear", "srh3"]
FEWEST = (100, 50)  # sets and spells for any verdict
WORST = (0.7, 15, 7)  # tools' error against the difference between storms of a set; % not measured in a group; difference between groups


def pair(s):
    z = lambda k, base: (s[k] - MID[base]) / SD[base]
    return s.assign(pair=(z("rot", "rot") + z("mincc", "mincc")) / 2, early=(z("rot_early", "rot") + z("mincc_early", "mincc")) / 2)


def load(part):
    """Real and fake sets of storms without any hail report near their way from 120 to 10 minutes before T (sets.fresh).
    The deciding fake by reported size takes small storms with earlier hail too: chosen before opening, because it has twice as many."""
    t, _ = A.load(part)
    t["mincc_early"] *= -1
    o = pd.read_parquet(f"{WORK}/storms-{part}.parquet")
    every = sets.fit(o)
    o = sets.fit(o[o.name.isin(pd.read_parquet(f"{WORK}/fresh-{part}.parquet").name)])
    t = pair(t)
    kinds = (("real", sets.real(o)), ("size", sets.fakes(every, "size")), ("size, like for like", sets.fakes(o, "size")), ("stronger", sets.fakes(o, "mesh_t")), ("watched", sets.fakes(o, "people")))
    out = {k: s.merge(t, on="name") for k, s in kinds}
    return t, out | {"with earlier hail": pd.read_parquet(f"{WORK}/sets-{part}.parquet").merge(t, on="name")}


def close(s, km=150, minutes=60):
    e = s[s.tor].set_index("name")
    la, lo, t = (s.set.map(e[k]) for k in ("lat", "lon", "t"))
    d = np.hypot((s.lon - lo) * 111.2 * np.cos(np.radians(s.lat)), (s.lat - la) * 111.2)
    return s[(d <= km) & ((s.t - t).abs() <= minutes * 60)]


if __name__ == "__main__":
    part, draws = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 2000
    check(part)
    t, d = load(part)
    S, Z, F, W = d["real"], d["size"], d["stronger"], d["watched"]
    f = lambda d, k="pair", b=B, c=A.CURVE: C.odds(d, k, b, c)
    A.balance(t, dict(sets=S))
    err = A.error(t, S)
    # One kind of range decides everywhere: 95% from redrawing whole spells.
    b = A.boots([S, Z, F], "pair", draws)
    q = lambda a: np.exp(np.nanquantile(a, [0.025, 0.975]))
    r, z, g, w = f(S), f(Z), f(F), f(W, b=["cell_km", "age", "std"])
    lo, hi = q(b[:, 0])
    beat = q(b[:, 0] - b[:, 1])
    x = C.simex(S, "pair", B, A.CURVE, err)
    big = S[S.tor].groupby("day").size().idxmax()
    n, e, air = f(S[S.day != big]), f(S, "early"), f(S, b=B + AIR)
    print(f"\nMAIN NUMBER          {r['odds']:.2f}, redrawn range {lo:.2f} to {hi:.2f}   (calculated: {A.line(r)})")
    print(f"fake: larger report  {z['odds']:.2f}, redrawn {q(b[:, 1]).round(2)}, {z['sets']} sets, {z['spells']} spells")
    print(f"real / that fake     {np.exp(r['b'] - z['b']):.2f}, redrawn {beat.round(2)}")
    print(f"real / fake doubled  {np.exp(r['b'] - 2 * z['b']):.2f}, redrawn {q(b[:, 0] - 2 * b[:, 1]).round(2)}   (the fake sees about half of what strength does; decides nothing)")
    print("MESH alone, real and fake:", A.line(f(S, "mesh", A.BASE, ())), "|", A.line(f(Z, "mesh", A.BASE, ())))
    print("fake: just watched  ", A.line(w))
    print("tools' error out    ", A.line(x))
    print(f"without {big}  ", A.line(n))
    print("with the air        ", A.line(air), "(CAPE, shear, helicity)")
    print("42 to 25 min only   ", A.line(e))
    u = S.drop_duplicates("name")
    miss = [100 * u[u.tor == k].pair.isna().mean() for k in (True, False)]
    within = lambda k: err[k] / np.sqrt((S.groupby("set")[k].transform(lambda v: v - v.mean()) ** 2).sum() / max(1, S[k].notna().sum() - S.set.nunique()))
    base = {f"at least {FEWEST[0]} sets and {FEWEST[1]} spells": r["sets"] >= FEWEST[0] and r["spells"] >= FEWEST[1], f"not measured: {miss[0]:.0f}% of the giant, {miss[1]:.0f}% of the small": max(miss) <= WORST[1] and abs(miss[0] - miss[1]) <= WORST[2], "tools' error small enough": max(within("mesh"), within("std")) <= WORST[0]}
    first = {"range above 1": lo > 1, "1.25 or more": r["odds"] >= 1.25}
    fake = {"beats 'larger report'": beat[0] > 1}
    rest = {"just watched shows nothing": w["lo"] <= 1, "1.25 or more without the tools' error": x["odds"] >= 1.25, "1.25 or more without the biggest day": n["odds"] >= 1.25, "1.25 or more with the air": air["odds"] >= 1.25}
    for k, v in (base | first | fake | rest).items():
        print("  ", "yes" if v else "NO ", k)
    ok = lambda m: all(m.values())
    verdict = lambda first, fake, rest: "UNDECIDED (too few or badly measured)" if not ok(base) else "YES: adds to the two known tools (not: more than a strong storm)" if ok(first | fake | rest) else "NO" if hi < 1.25 else "UNDECIDED: more than the two tools on these days, but can't be told apart from storm strength" if ok(first) and not ok(fake) else "UNDECIDED"
    v = verdict(first, fake, rest)
    print("RESULT:", v)
    y = d["size, like for like"]
    c = A.boots([S, y], "pair", draws)
    also = q(c[:, 0] - c[:, 1])
    v2 = verdict(first, {"": also[0] > 1}, rest)
    print(f"With the fake also free of earlier hail: {A.line(f(y))}; real / fake redrawn {also.round(2)}: {'the same verdict' if v2 == v else 'ANOTHER VERDICT, the page says so: ' + v2}")
    print("Earlier than 25 minutes may be said:", "yes" if e["lo"] > 1 else "NO, only the last 25 to 10 minutes")
    if part == "open":
        print("(On the open days this is no result: the rules were built on them.)")
    print("\nBeside it, decides nothing")
    print(f"  fake: just stronger  {g['odds']:.2f}, redrawn {q(b[:, 2]).round(2)}, {g['sets']} sets; real / fake {np.exp(r['b'] - g['b']):.2f} {q(b[:, 0] - b[:, 2]).round(2)}")
    if part == "closed":
        o = load("open")[1]["size"]
        print("  larger report, open and closed days", A.line(f(pd.concat([Z, o.assign(spell=o.spell + 10000)]))))
    for k in ("rot", "mincc", "wide", "right"):
        print(f"  {k:18s}", A.line(f(S, k)))
    look = set(l.split()[0] for l in open(f"{A.HERE}/looked-at-days.txt"))
    # 2026: without the days on which only weather models were compared.
    look |= {l.split()[0] for l in open(f"{A.HERE}/looked-at-days-2026.txt") if l.split()[1] != "research/radar-map/models"}
    for k, s in (("with earlier hail", d["with earlier hail"]), ("150 km and 1 hour", close(S)), ("days nobody used", S[~S.day.isin(look)]), ("without 2026", S[S.day < "2026"]), ("2.5 in or more", S[S.set.isin(S.name[S.tor & (S["size"] >= 2.5)])]), ("2 places or more", S[S.places >= 2]), ("45 to 90 km", S[S.cell_km.between(45, 90)])):
        print(f"  {k:18s}", A.line(f(s)))
    print("  without the tools ", A.line(f(S, b=A.BASE, c=())))
