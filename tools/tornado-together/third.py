"""
Does a third voice help the join?  The rule: THIRD.md.

  python third.py <work> <folder with one, two and line.parquet> <days> <voice.parquet: row, chance> <out folder> [days the voice learned from.txt]

The folder is what join.py writes. Writes with.parquet and without.parquet for gain.py.
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import rows
import alone as A
import count as C
import differ as D
import join
import judge as J
import places as P
from where import LA, LO

ASKED = "counted/places-for-a-third-voice.parquet"
TWO, THREE = ["one", "two"], ["one", "two", "voice"]


def table(folder, truth, days, voice):
    """The asked places with both paths' chances beside each other, as join.table has them, the voice's, and whether a mark there would be right."""
    ask = pd.read_parquet(os.path.join(rows.HERE, ASKED))
    line = pd.read_parquet(f"{folder}/line.parquet").reset_index(drop=True)
    assert (line.id.to_numpy()[ask.row] == ask.id.to_numpy()).all(), "the list of places belongs to another line.parquet"
    one, two = (pd.read_parquet(f"{folder}/{n}.parquet") for n in ("one", "two"))
    bare = {"one": one.assign(id=one.id.str[4:]), "two": two.assign(id=two.id.str[4:])}  # join.table puts the path before the id
    q = join.table(bare["one"], bare["two"], truth, days)
    assert len(q) == len(line) and (q.id.to_numpy() == line.id.to_numpy()).all() and (q.t.to_numpy() == line.t.to_numpy()).all(), "another order than the join's"
    q["finished"] = line.score.to_numpy()
    q = q.iloc[ask.row.to_numpy()].assign(row=ask.row.to_numpy())
    v = pd.read_parquet(voice)
    assert v.row.is_unique and set(v.row) <= set(ask.row), "rows that weren't asked about"
    v = v.set_index("row").chance.astype(float)
    assert ((v >= 0) & (v <= 1) | v.isna()).all(), "chances outside 0 to 1"
    return q.assign(voice=q.row.map(v).clip(0.01, 0.99).to_numpy()).reset_index(drop=True)


def columns(q, names):
    """As join.columns; the voice in log odds too."""
    x = join.columns(q, names)
    for k, n in enumerate(names):
        if n == "voice":
            v = q[n].to_numpy(float)
            x[:, 2 * k] = np.where(np.isfinite(v), A.logit(v), 0)
    return x


def halves(q, w, days, names):
    """Each row's chance by a line that has learned on the other half, without the 3 days around a looked-at one."""
    out, weights = np.zeros(len(q)), []
    day, x, y, u = q.day.to_numpy(), columns(q, names), q.y.to_numpy(bool), q.day.map(w).to_numpy(float)
    near = lambda d: {str(rows.dt.date.fromisoformat(d) + rows.dt.timedelta(k)) for k in range(-3, 4)}
    for side in (0, 1):
        look = {d for d in days if A.half(d) == side}
        learn = [d for d in days if d not in look and not near(d) & look]
        k, me = np.isin(day, learn), np.isin(day, list(look))
        m = join.Line(x[k], y[k], u[k])
        out[me] = m.predict(x[me])
        weights.append((len(learn), m.said(names)))
    return out, weights


def main(work, folder, listed, voice, out, learned=None):
    days, truth = rows.allowed(open(listed).read().split()), C.Truth(work)
    if learned:
        shut = set(open(learned).read().split())
        near = {str(rows.dt.date.fromisoformat(d) + rows.dt.timedelta(k)) for d in shut for k in range(-3, 4)}
        print(f"left out because the voice learned there or within 3 days: {len(set(days) & near)} days")
    w = rows.day_weights(days, work)
    q = table(folder, truth, days, voice)
    if learned:
        days = [d for d in days if d not in near]
        w = {d: w[d] for d in days}
        q = q[q.day.isin(set(days))].reset_index(drop=True)
    os.makedirs(out, exist_ok=True)
    far = np.concatenate([np.hypot((a[:, None] - LA) * J.KM, (o[:, None] - LO) * J.KM * np.cos(np.radians(a))[:, None]).min(1) for a, o in zip(np.array_split(q.lat.to_numpy(float), 50), np.array_split(q.lon.to_numpy(float), 50))])
    silent = q.voice.isna().to_numpy()
    print(f"{len(q)} places on {q.day.nunique()} of {len(days)} days; the voice is silent at {100 * silent.mean():.1f} of 100: " + ", ".join(f"{n} {100 * silent[k].mean():.0f}" for n, k in (("under 60 km", far < 60), ("60 to 100", (far >= 60) & (far <= 100)), ("100 to 150", (far > 100) & (far <= 150)), ("beyond", far > 150)) if k.any()))
    score = {}
    for n, names in (("without", TWO), ("with", THREE)):
        score[n], weights = halves(q, w, days, names)
        for side, (d, s) in enumerate(weights):
            print(f"{n} the voice, looked at on half {side}, learned on {d} days: {s}")
    ok = all(s["voice"] > 0 for _, s in weights)
    keep = ["day", "t", "lat", "lon", "east", "north", "id"]
    for n, s in score.items():
        q[keep].assign(score=s).to_parquet(f"{out}/{n}.parquet")
    q = q.assign(**{f"s_{n}": s for n, s in score.items()}).sort_values("day", kind="stable").reset_index(drop=True)
    have = q.day.to_numpy()
    A.GOT["order"] = sorted(set(have))
    A.GOT["cuts"] = np.searchsorted(have, A.GOT["order"])[1:]
    A.GOT["by"] = dict(tuple(q.assign(score=0.0)[[*keep, "score"]].groupby("day")))
    A.GOT["near"] = {d: truth.near(d)[0] for d in days}
    split = lambda v: dict(zip(A.GOT["order"], np.split(v, A.GOT["cuts"])))
    lists = {"without the voice": q.s_without, "with the voice": q.s_with, "the finished join (shown)": q.finished, "the voice alone (shown)": q.voice.fillna(0)}
    res = {n: {} for n in lists}
    with Pool(4) as pool:
        for side in (0, 1):
            look = [d for d in days if A.half(d) == side]
            some = [d for d in look if d in set(A.GOT["order"])]
            goal = A.MARKS * sum(w[d] for d in look) / sum(w[d] for d in some)  # days without a place count too
            for n, s in lists.items():
                h, got = A.at_level(pool, split(s.to_numpy(float)), some, w, goal)
                print(f"level of {n}, half {side}: {h:.3f}")
                res[n] |= dict(zip(some, got))
    report(res, days, w, truth, ok, q)


def report(res, days, w, truth, weight_ok, q):
    import shapely

    near, empty = A.GOT["near"], (0, 0, {}, 0)
    W, draws = np.array([w[d] for d in days]), J.draws(days)
    T = np.array([sum(x["day"] == d for x in near[d]) for d in days], float)
    big = np.argsort(-T, kind="stable")[:3]
    of = {}
    print(f"\n{len(days)} days, {int(T.sum())} tornadoes\n\n| | marks a day, weighted | right marks | right of 100, weighted | wrong a day, weighted | before touchdown | 5 min or more | 10 | 15 | EF2+: before, 10 | found in all | begun within 20 km of another |\n" + "|---" * 12 + "|")
    for n, r in res.items():
        r = [r.get(d, empty) for d in days]
        m, ok = np.array([x[0] for x in r], float), np.array([x[1] for x in r], float)
        of[n] = {"before touchdown": A.before(r), "10 minutes or more": A.before(r, 10), "right marks": ok, "wrong marks": m - ok, "found": np.array([len(x[2]) for x in r], float)}
        ef = lambda k: sum(sum(1 for i, v in x[2].items() if near[d][i]["ef"] >= 2 and (v > 0 if k == 0 else v >= k)) for x, d in zip(r, days))
        print(f"| {n} | {m @ W / W.sum():.2f} | {ok.sum():.0f} | {100 * (ok @ W) / max(m @ W, 1e-9):.1f} | {(m - ok) @ W / W.sum():.2f} | {A.before(r).sum():.0f} | {A.before(r, 5).sum():.0f} | {A.before(r, 10).sum():.0f} | {A.before(r, 15).sum():.0f} | {ef(0)}, {ef(10)} | {of[n]['found'].sum():.0f} | {sum(x[3] for x in r)} of {m.sum():.0f} |")
    lead = []
    for d in days:
        war = truth.near(d)[1]
        for x in near[d]:
            if x["day"] == d:
                v = [u["t0"] for u in war if u["t0"] <= x["t0"] < u["t1"] and shapely.contains_xy(u["area"], x["lon"], x["lat"])]
                lead.append((x["t0"] - min(v)) / 60 if v else -1)
    lead = np.array(lead)
    print(f"| first tornado warning (not held to a number) | | | | | {(lead > 0).sum()} | {(lead >= 5).sum()} | {(lead >= 10).sum()} | {(lead >= 15).sum()} | | | |")
    side, a, b = np.array([A.half(d) for d in days]), of["with the voice"], of["without the voice"]
    print("\n**With the voice minus without**\n\n| | all | 90% | 95% | 99% | without the three biggest days, 90% | even blocks | odd blocks |\n" + "|---" * 8 + "|")
    f = lambda z, p: "[{:+.0f} to {:+.0f}]".format(*np.percentile(z @ draws, [50 - p / 2, 50 + p / 2]))
    for k in b:
        x = a[k] - b[k]
        y = x.copy()
        y[big] = 0
        print(f"| {k} | {x.sum():+.0f} | {f(x, 90)} | {f(x, 95)} | {f(x, 99)} | {y.sum():+.0f} {f(y, 90)} | {x[side == 0].sum():+.0f} | {x[side == 1].sum():+.0f} |")
    x = a["before touchdown"] - b["before touchdown"]
    y = x.copy()
    y[big] = 0
    p5, p2 = np.percentile(x @ draws, [5, 2.5])
    say = {"90% range above zero": p5 > 0, "above zero in the even blocks": x[side == 0].sum() > 0, "and in the odd": x[side == 1].sum() > 0, "without the three biggest days": y.sum() > 0, "right marks at least 95 of 100": a["right marks"].sum() >= A.KEEP * b["right marks"].sum(), "the voice's weight above zero in both halves": weight_ok}
    print("\n" + "; ".join(f"{k}: {'yes' if v else 'no'}" for k, v in say.items()))
    print("By THIRD.md:", "not a lead" if not all(say.values()) else "a lead, and the 95% range is above zero" if p2 > 0 else "a lead for a version 3 only (95% range not above zero)")
    knows(res, days, near, q)


def knows(res, days, near, q):
    """Of the tornadoes the list without the voice misses or finds late: is the best right place higher among all places by the voice than by that list?"""
    rank = lambda v: pd.Series(v).rank(pct=True).to_numpy()
    q = q.assign(rj=rank(q.s_without), rv=rank(q.voice.fillna(0)))
    by, count = dict(tuple(q.groupby("day"))), {"late": [0, 0, 0], "not found": [0, 0, 0], "before": [0, 0, 0]}
    for d in days:
        got = res["without the voice"].get(d, (0, 0, {}, 0))[2]
        for j, x in enumerate(near[d]):
            if x["day"] != d or d not in by:
                continue
            z = by[d]
            z = z[(z.t > x["t0"] - 1800) & (z.t <= x["t0"]) & (abs(z.lat - x["lat"]) < 1.2) & (abs(z.lon - x["lon"]) < 1.6)]
            if not len(z):
                continue
            t, p = J.table(z.assign(score=np.arange(len(z), dtype=float))), J.path(near[d])
            k = t[5].astype(int)[[i for i in range(len(t[0])) if j in J.right(t, i, p)]]
            if not len(k):
                continue
            c = count["not found" if j not in got else "before" if got[j] > 0 else "late"]
            a, b = z.rj.to_numpy()[k].max(), z.rv.to_numpy()[k].max()
            c[0] += 1
            c[1] += b > a
            c[2] += b >= 0.99 > a
    print("\n| By the list without the voice | with a right place in time | higher by the voice | among the highest 1 of 100 by the voice, not by the list |\n|---|---|---|---|")
    for k, (n, a, b) in count.items():
        print(f"| {k} | {n} | {a} | {b} |")


if __name__ == "__main__":
    main(*sys.argv[1:])
