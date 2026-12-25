"""
May one path speak alone when it is sure?  The rule: ALONE.md.

  python alone.py <work> <folder with one, two and line.parquet> <days> [third voice=table.parquet]

The three files are those that join.py writes (whole, not the cut ones in counted/): line.parquet holds every row of both paths.
"""
import itertools
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import rows
import count as C
import differ as D
import judge as J

NEVER = -99.0
STEPS = (NEVER, -1.0, 0.0, 1.0)
MARKS, KEEP = 2.7, 0.95
SETTINGS = [(j, a, b) for j, a, b in itertools.product((True, False), STEPS, STEPS) if j or a > NEVER or b > NEVER]
logit = lambda p: np.log(np.clip(p, 1e-4, 1 - 1e-4) / (1 - np.clip(p, 1e-4, 1 - 1e-4)))
half = lambda d: rows.dt.date.fromisoformat(d).toordinal() // 14 % 2


def voices(folder):
    """Every row with what the join says and what its own path says, as log odds."""
    q = pd.read_parquet(f"{folder}/line.parquet").reset_index(drop=True)
    q["J"], q["A"], q["B"] = logit(q.score.to_numpy()), np.nan, np.nan
    e = pd.read_parquet(f"{folder}/either.parquet").reset_index(drop=True)
    assert len(e) == len(q) and (e.id.to_numpy() == q.id.to_numpy()).all() and (e.t.to_numpy() == q.t.to_numpy()).all()
    q["E"] = logit(e.score.to_numpy())
    me = q.id.str.startswith("one ")
    for c, n, k in (("A", "one", me), ("B", "two", ~me)):
        p = pd.read_parquet(f"{folder}/{n}.parquet").reset_index(drop=True)
        r = q[k]
        assert len(r) == len(p) and (r.id.to_numpy() == p.id.to_numpy()).all() and (r.t.to_numpy() == p.t.to_numpy()).all(), "the files don't belong together"
        q.loc[k, c] = logit(p.score.to_numpy())
    return q


def loudest(q, setting):
    j, a, b = setting
    say = [q.J.to_numpy() if j else np.full(len(q), -np.inf)]
    say += [np.where(np.isfinite(q[c]), q[c] + x, -np.inf) if x > NEVER else np.full(len(q), -np.inf) for c, x in (("A", a), ("B", b))]
    return np.max(say, 0)


GOT = {}


def _close(b, a, km=20):
    """Does b begin while a, begun before it, still holds within 20 km?"""
    d = b[0] - a[0]
    y, x = (b[1] - a[1]) * J.KM - a[4] * d / 1000, (b[2] - a[2]) * J.KM * np.cos(np.radians(b[1])) - a[3] * d / 1000
    return 0 <= d <= J.HOLDS and x * x + y * y <= km * km


def _marks(a):
    day, s, h = a
    q = GOT["by"][day]
    keep = s >= h
    tor = GOT["near"][day]
    if not keep.any():
        return 0, 0, {}, 0
    m = D.begun(q[keep].assign(score=s[keep]), h, tor, day)
    first = {}
    for x in m:
        for k in x[5]:
            first[k] = min(first.get(k, np.inf), x[0])
    return len(m), sum(bool(x[5]) for x in m), {k: (tor[k]["t0"] - v) / 60 for k, v in first.items() if tor[k]["day"] == day}, sum(any(_close(x, y) for y in m[:i]) for i, x in enumerate(m))


def at_level(pool, s, days, w, goal=MARKS):
    """The lowest level with at most `goal` weighted marks a day, and what comes of it on each day."""
    all_ = np.sort(np.concatenate([v for d in days for v in (s[d],)]))[::-1]
    all_ = all_[np.isfinite(all_)]
    W = np.array([w[d] for d in days])
    lo, hi, best = 0, min(len(all_) - 1, 400 * len(days)), None  # as ranks: more rows, more marks
    while hi - lo > max(1, lo // 400):
        mid = (lo + hi) // 2
        r = pool.map(_marks, [(d, s[d], all_[mid]) for d in days], chunksize=8)
        if (np.array([x[0] for x in r]) @ W) / W.sum() > goal:
            hi = mid
        else:
            lo, best = mid, (all_[mid], r)
    return best if best else (all_[lo], pool.map(_marks, [(d, s[d], all_[lo]) for d in days], chunksize=8))


def before(r, k=0):
    return np.array([sum((v > 0) if k == 0 else (v >= k) for v in x[2].values()) for x in r], float)


def choose(pool, q, days, w, goal):
    split = lambda v: dict(zip(GOT["order"], np.split(v, GOT["cuts"])))
    ref = at_level(pool, split(loudest(q, (True, NEVER, NEVER))), days, w, goal)
    right = lambda r: sum(x[1] for x in r)
    out = []
    for z in SETTINGS:
        h, r = at_level(pool, split(loudest(q, z)), days, w, goal)
        out.append((before(r).sum(), -(max(z[1], -9) + max(z[2], -9)), z, right(r)))
    ok = [x for x in out if x[3] >= KEEP * right(ref[1])]
    return max(ok)[2], sorted(ok, reverse=True)[:5], before(ref[1]).sum(), right(ref[1])


def main(work, folder, listed):
    days, truth = rows.allowed(open(listed).read().split()), C.Truth(work)
    w = rows.day_weights(days, work)
    q = voices(folder).sort_values("day", kind="stable").reset_index(drop=True)
    have = q.day.to_numpy()
    GOT["order"] = sorted(set(have))
    GOT["cuts"] = np.searchsorted(have, GOT["order"])[1:]
    GOT["by"] = dict(tuple(q[["day", "t", "lat", "lon", "east", "north", "score", "id"]].groupby("day")))
    GOT["near"] = {d: truth.near(d)[0] for d in days}
    for d in days:
        GOT["by"].setdefault(d, GOT["by"][GOT["order"][0]][:0])
    war = {d: truth.near(d)[1] for d in days}
    none = np.empty(0)
    split = lambda v: {d: none for d in days} | dict(zip(GOT["order"], np.split(v, GOT["cuts"])))
    names = {"the join": (True, NEVER, NEVER), "path 1 alone": (False, 0.0, NEVER), "path 2 alone": (False, NEVER, 0.0), "both side by side": (False, 0.0, 0.0), "either": q.E.to_numpy()}
    res = {n: {} for n in (*names, "the rule")}
    levels = {}
    with Pool(4) as pool:
        for side in (0, 1):
            learn, look = [d for d in days if half(d) != side], [d for d in days if half(d) == side]
            learn_, look_ = [d for d in learn if d in set(GOT["order"])], [d for d in look if d in set(GOT["order"])]
            w_ = {d: w[d] for d in days}
            # Days on which neither path said anything count too: with no marks, but with their weight.
            goal = lambda some, those: MARKS * sum(w[d] for d in some) / sum(w[d] for d in those)
            z, top, j, r = choose(pool, q, learn_, w_, goal(learn, learn_))
            print(f"chosen on {len(learn)} days, looked at on {len(look)}: join {z[0]}, a {z[1]}, b {z[2]}; there {top[0][0]:.0f} before touchdown, the join {j:.0f}; right {top[0][3]} and {r}; the next: {[(x[2], int(x[0])) for x in top[1:]]}", flush=True)
            for n, s in {**names, "the rule": z}.items():
                h, got = at_level(pool, split(s if isinstance(s, np.ndarray) else loudest(q, s)), look_, w, goal(look, look_))
                levels[n, side] = float(1 / (1 + np.exp(-h)))
                res[n] |= dict(zip(look_, got))
    report(res, days, w, GOT["near"], war, levels, folder, q, split)


def report(res, days, w, near, war, levels, folder, q, split):
    import shapely

    empty = (0, 0, {}, 0)
    W, draws = np.array([w[d] for d in days]), J.draws(days, seed=1)
    T = np.array([sum(x["day"] == d for x in near[d]) for d in days], float)
    strong = {d: {k for k, x in enumerate(near[d]) if x["day"] == d and x["ef"] >= 2} for d in days}
    big = np.argsort(-T, kind="stable")[:3]
    print("\nlevels", {f"{n}, half {s}": round(v, 3) for (n, s), v in levels.items()})
    print(f"\n{len(days)} days, {int(T.sum())} tornadoes\n\n| | marks a day, weighted | right marks | right of 100, weighted | wrong a day, weighted | before touchdown | 5 min or more | 10 | 15 | EF2+: before, 10 | found in all | begun within 20 km of another |\n" + "|---" * 12 + "|")
    of = {}
    for n, r in res.items():
        r = [r.get(d, empty) for d in days]
        m, ok = np.array([x[0] for x in r], float), np.array([x[1] for x in r], float)
        of[n] = {"before touchdown": before(r), "10 minutes or more": before(r, 10), "right marks": ok, "wrong marks": m - ok, "marks": m, "found": np.array([len(x[2]) for x in r], float)}
        ef = lambda k: sum(sum(1 for i, v in x[2].items() if i in strong[d] and (v > 0 if k == 0 else v >= k)) for x, d in zip(r, days))
        print(f"| {n} | {m @ W / W.sum():.2f} | {ok.sum():.0f} | {100 * (ok @ W) / (m @ W):.1f} | {(m - ok) @ W / W.sum():.2f} | {before(r).sum():.0f} | {before(r, 5).sum():.0f} | {before(r, 10).sum():.0f} | {before(r, 15).sum():.0f} | {ef(0)}, {ef(10)} | {of[n]['found'].sum():.0f} | {sum(x[3] for x in r)} of {m.sum():.0f} |")
    lead = []
    for d in days:
        for x in near[d]:
            if x["day"] == d:
                v = [u["t0"] for u in war[d] if u["t0"] <= x["t0"] < u["t1"] and shapely.contains_xy(u["area"], x["lon"], x["lat"])]
                lead.append(((x["t0"] - min(v)) / 60 if v else -1, x["ef"] >= 2))
    v, e = (np.array(z) for z in zip(*lead))
    print(f"| first tornado warning (not held to a number) | | | | | {(v > 0).sum()} | {(v >= 5).sum()} | {(v >= 10).sum()} | {(v >= 15).sum()} | {(e & (v > 0)).sum()}, {(e & (v >= 10)).sum()} | | |")
    side, verdict = np.array([half(d) for d in days]), {}
    for n in ("the rule", "both side by side", "either"):
        print(f"\n**{n} minus the join**\n\n| | all | 90% | 99% | 99.5% | without the three biggest days, 90% | even blocks | odd blocks |\n" + "|---" * 8 + "|")
        for k in of["the join"]:
            x = of[n][k] - of["the join"][k]
            y = x.copy()
            y[big] = 0
            f = lambda z, p: "[{:+.0f} to {:+.0f}]".format(*np.percentile(z @ draws, [50 - p / 2, 50 + p / 2]))
            print(f"| {k} | {x.sum():+.0f} | {f(x, 90)} | {f(x, 99)} | {f(x, 99.5)} | {y.sum():+.0f} {f(y, 90)} | {x[side == 0].sum():+.0f} | {x[side == 1].sum():+.0f} |")
            if k == "before touchdown":
                verdict[n] = np.percentile(x @ draws, 5) > 0 and y.sum() > 0 and x[side == 0].sum() > 0 and x[side == 1].sum() > 0 and of[n]["right marks"].sum() >= KEEP * of["the join"]["right marks"].sum()
    b = {n: of[n]["before touchdown"].sum() for n in of}
    pick = "the rule" if b["the rule"] > max(b["both side by side"], b["either"]) else "both side by side"
    print(f"\nBy ALONE.md the candidate is: {pick};", "a lead" if verdict[pick] else "not a lead", {n: bool(v) for n, v in verdict.items()})


if __name__ == "__main__":
    main(*sys.argv[1:4])
