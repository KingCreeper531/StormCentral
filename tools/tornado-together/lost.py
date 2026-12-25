"""Where the joined list loses its tornadoes: python lost.py <work> <folder with one, two and line.parquet> <days>      The plan: WHERE-LOST.md. It only explains."""
import math
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import rows
import count as C
import differ as D
import judge as J
from where import LA, LO, km

LISTS = ("one", "two", "line")
B4, LATE, NOT = "before", "late", "not found"


def places(q, tor, j):
    """The rows in the half hour before touchdown from which a mark would have been right about this tornado."""
    x = tor[j]
    near = q[(q.t > x["t0"] - 1800) & (q.t <= x["t0"]) & (abs(q.lat - x["lat"]) < 1.2) & (abs(q.lon - x["lon"]) < 1.6)]
    if not len(near):
        return near
    t, p = J.table(near), J.path(tor)
    ok = [j in J.right(t, i, p) for i in range(len(t[0]))]
    out = pd.DataFrame({"t": t[0], "score": t[5]})[ok]
    out["key"] = [round(a * 1e4) for a in t[1][ok]] if len(out) else []
    return out


def one(a):
    import shapely

    day, q, h, tor, war = a
    first = {}
    for n in LISTS:
        for m in D.begun(q[n], h[n], tor, day):
            for j in m[5]:
                first[n, j] = min(first.get((n, j), np.inf), m[0])
    out = []
    for j, x in enumerate(tor):
        if x["day"] != day:
            continue
        r = {"day": day, "ef2": x["ef"] >= 2, "ef1": x["ef"] == 1, "km": km(x["lat"], x["lon"], LA, LO).min()}
        for n in LISTS:
            r[n] = (x["t0"] - first[n, j]) / 60 if (n, j) in first else np.nan
            p = places(q[n], tor, j)
            r[f"high {n}"] = p.score.max() / h[n] if len(p) else np.nan
            r[f"since {n}"] = (x["t0"] - p.t.min()) / 60 if len(p) else np.nan
        w = [v for v in war if v["t0"] <= x["t0"] < v["t1"] and shapely.contains_xy(v["area"], x["lon"], x["lat"])]
        r["warning"] = min(30, (x["t0"] - min(v["t0"] for v in w)) / 60) if w else np.nan
        out.append(r)
    return out


def main(work, folder, listed):
    want = open(listed).read().split()
    days, truth = rows.allowed(want), C.Truth(work)
    w = rows.day_weights(days, work)
    W = np.array([w[d] for d in days])
    q = {n: pd.read_parquet(f"{folder}/{n}.parquet") for n in LISTS}
    h = {n: D.threshold(C.Counted(truth, days, v), W, 2.7) for n, v in q.items()}
    by = {n: dict(tuple(v.groupby("day"))) for n, v in q.items()}
    with Pool(4) as p:
        r = pd.DataFrame([x for g in p.map(one, [(d, {n: by[n].get(d, q[n][:0]) for n in LISTS}, h, *truth.near(d)) for d in days], chunksize=2) for x in g])
    how = {n: np.where(r[n] > 0, B4, np.where(r[n].notna(), LATE, NOT)) for n in LISTS}
    a, b, j = (how[n] for n in LISTS)
    r["group"] = np.select([j == B4, j == LATE, r["high line"] >= 1, r["high one"].isna() & r["high two"].isna(), r["high two"].isna(), r["high one"].isna()], ["found before touchdown", "found late", "over the level, no right mark", "nobody spoke", "only path 1 spoke", "only path 2 spoke"], "both spoke, too low")
    draws, at = J.draws(days), {d: i for i, d in enumerate(days)}

    def share(yes, of=None):
        of = np.ones(len(r), bool) if of is None else np.asarray(of)
        i = r.day.map(at).to_numpy()
        s, n = np.bincount(i[of], np.asarray(yes, float)[of], len(days)), np.bincount(i[of], minlength=len(days))
        with np.errstate(all="ignore"):
            lo, hi = np.nanpercentile(100 * (s @ draws) / (n @ draws), [5, 95])
        return f"{100 * s.sum() / n.sum():.0f} [{lo:.0f} to {hi:.0f}]"

    print("levels", {n: round(float(v), 3) for n, v in h.items()}, len(r), "tornadoes on", len(days), "days")
    cuts = {"all": np.ones(len(r), bool), "EF0, unknown": ~r.ef2 & ~r.ef1, "EF1": r.ef1, "EF2+": r.ef2, "under 60 km": r.km < 60, "60 to 100": r.km.between(60, 100), "over 100": r.km > 100}
    print("\n| Of 100 | number | " + " | ".join(f"{k} ({int(np.sum(v))})" for k, v in cuts.items()) + " |\n" + "|---" * (len(cuts) + 2) + "|")
    for g in ("found before touchdown", "found late", "nobody spoke", "only path 1 spoke", "only path 2 spoke", "both spoke, too low", "over the level, no right mark"):
        k = (r.group == g).to_numpy()
        print(f"| {g} | {k.sum()} | {share(k)} | " + " | ".join(f"{100 * k[np.asarray(v)].mean():.0f}" for v in list(cuts.values())[1:]) + " |")
    print("\n| Path 1 | Path 2 | Tornadoes | Join: before | late | not found |\n|---|---|---|---|---|---|")
    for x in (B4, LATE, NOT):
        for y in (B4, LATE, NOT):
            k = (a == x) & (b == y)
            print(f"| {x} | {y} | {k.sum()} | " + " | ".join(str(int((j[k] == z).sum())) for z in (B4, LATE, NOT)) + " |")
    print("\nbefore touchdown: path 1", (a == B4).sum(), "path 2", (b == B4).sum(), "either", ((a == B4) | (b == B4)).sum(), "join", (j == B4).sum(), "; join before where neither was", ((j == B4) & (a != B4) & (b != B4)).sum())
    for n, me, other, k in (("path 1", "one", "two", (a == B4) & (b != B4)), ("path 2", "two", "one", (b == B4) & (a != B4))):
        lost = k & (j != B4)
        o = r[f"high {other}"]
        f = lambda z: f"{int(z.sum())}: other silent {int((z & o.isna()).sum())}, under half its level {int((z & (o < 0.5)).sum())}, half to its level {int((z & o.between(0.5, 1, inclusive='left')).sum())}, over {int((z & (o >= 1)).sum())}; join's highest, of its level, middle {r['high line'][z].median():.2f}; own highest {r[f'high {me}'][z].median():.2f}; late instead {int((z & (j == LATE)).sum())}"
        print(f"only {n} before: kept {f(k & ~lost)}\n   lost {f(lost)}")
    print("\n| Of 100, before touchdown | any | 5 min or more | 10 | 15 | EF2+, 10 |\n|---|---|---|---|---|---|")
    best = np.fmax(r.one, r.two)
    for n, v in (("path 1", r.one), ("path 2", r.two), ("the join", r.line), ("the earlier of both paths' marks", best), ("first tornado warning", r.warning), ("perfect from the first place either path had", np.fmax(r["since one"], r["since two"]))):
        print(f"| {n} | " + " | ".join(share(v > z if z == 0 else v >= z) for z in (0, 5, 10, 15)) + f" | {share(v >= 10, r.ef2)} |")
    print("\nThe highest chance of the join where both spoke, too low, of its level:", r["high line"][r.group == "both spoke, too low"].describe().round(2).to_dict())
    r.to_csv(f"{folder}/lost.csv", index=False)


if __name__ == "__main__":
    main(*sys.argv[1:])
