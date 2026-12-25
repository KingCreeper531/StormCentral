"""
Counts MARK-PLACE.md on the learning days.

  python place_count.py <work> <folder with rows.parquet and *.jsonl> <days.txt> [out.json]
"""
import datetime as dt
import glob
import itertools
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, f"{HERE}/../tornado-proof"]
import judge as J  # noqa: E402
import pairs as P  # noqa: E402

KM, CALC_S, PIECE_S, OLD_S, BACK_S, CUT_S, GOAL = J.KM, 40, 15, 720, 1800, 30, 2.7
SET_A = list(itertools.product((10, 15, 20), (5, 10, 15)))
SET_B = list(itertools.product((0.5, 1.0), (3, 6, 10)))
SET_C = (0.0, 0.25, 0.5)


def moved(lat, lon, e, n):
    """Moved by so many km."""
    return lat + n / KM, lon + e / (KM * np.cos(np.radians(lat)))


def between(la, lo, lb, ob):
    """From a to b, km east and north."""
    return (ob - lo) * KM * np.cos(np.radians(la)), (lb - la) * KM


def looks(folder):
    """(day, storm) → [(ready, time of the rotation, [(lat, lon, shear, strength)…])], by time of the scan."""
    out = {}
    for f in glob.glob(f"{folder}/*.jsonl"):
        for l in open(f):
            r = json.loads(l)
            for day, storm, la, lo, _, rot in r.get("looks", []):
                got = [(*moved(la, lo, q[0], q[1]), q[2], min(q[3], q[5])) for q in rot]
                out.setdefault((day, storm), []).append((max(r["up"], r["end"] + PIECE_S) + CALC_S, r["start"] + CUT_S, got))
    return {k: sorted(v, key=lambda x: x[1]) for k, v in out.items()}


def seen(x, ls):
    """What was there at a row's time: its scans of the last half hour, newest first; none if the newest is too old."""
    got = [q for q in ls if q[0] <= x["t"] and x["t"] - q[1] <= BACK_S][::-1]
    return got if got and x["t"] - q_start(got[0]) <= OLD_S else []


q_start = lambda q: q[1] - CUT_S


def near(x, scan, v, d):
    """The strongest rotation of v m/s or more within d km of the expected place, carried on to the row's time; or None."""
    best = None
    for la, lo, s, w in scan[2]:
        a, o = moved(la, lo, x["east"] * (x["t"] - scan[1]) / 1000, x["north"] * (x["t"] - scan[1]) / 1000)
        if w >= v and np.hypot(*between(x["elat"], x["elon"], a, o)) <= d and (best is None or w > best[3]):
            best = a, o, s, w, la, lo
    return best


def track(x, scans, now):
    """The rotation followed back: (time, lat, lon, shear), newest first."""
    out = [(scans[0][1], now[4], now[5], now[2])]
    for q in scans[1:]:
        t, la, lo, _ = out[-1]
        want = moved(la, lo, x["east"] * (q[1] - t) / 1000, x["north"] * (q[1] - t) / 1000)
        c = [(np.hypot(*between(*want, r[0], r[1])), r) for r in q[2]]
        c = min(c, default=(99, None), key=lambda z: z[0])
        if c[0] <= 5:
            out.append((q[1], c[1][0], c[1][1], c[1][2]))
    return out


def growth(tr):
    """How much the logarithm of the shear grew against 6 to 15 minutes before."""
    old = [q for q in tr if 360 <= tr[0][0] - q[0] <= 900]
    return None if not old else float(np.log(tr[0][3] / old[0][3]))


def own_motion(tr):
    if len(tr) < 3 or tr[0][0] - tr[-1][0] < 480:
        return None
    t = np.array([q[0] for q in tr], float)
    e, n = between(tr[0][1], tr[0][2], np.array([q[1] for q in tr]), np.array([q[2] for q in tr]))
    return np.polyfit(t - t[0], e, 1)[0] * 1000, np.polyfit(t - t[0], n, 1)[0] * 1000


def facts(a):
    """Per row of a day that can begin a mark: everything the three changes need. No outcome."""
    day, g, ls = a
    rows = g.to_dict("records")
    by = [seen(x, ls.get((day, x["storm"]), [])) for x in rows]
    t = np.array([x["t"] for x in rows])
    out = []
    for i, x in enumerate(rows):
        if x["other"]:
            continue
        f = {"row": x["row"], "a": {}, "b": None, "c": None}
        s = by[i]
        if s:
            for v, d in SET_A:
                r = near(x, s[0], v, d)
                if r:
                    f["a"][v, d] = r[:2]
            r = near(x, s[0], 10, 10)
            if r:
                tr = track(x, s, r)
                f["b"] = own_motion(tr)
                mine = growth(tr)
                best = None
                for j in np.flatnonzero((t <= x["t"]) & (t > x["t"] - 240)):
                    y = rows[j]
                    if y["storm"] == x["storm"] or not by[j]:
                        continue
                    # The other storm's newest row stands for it.
                    if any(rows[k]["storm"] == y["storm"] and t[k] > t[j] and t[k] <= x["t"] for k in range(j + 1, len(rows))):
                        continue
                    back = (x["t"] - y["t"]) / 1000
                    la, lo = moved(y["elat"], y["elon"], y["east"] * back, y["north"] * back)
                    if np.hypot(*between(x["elat"], x["elon"], la, lo)) > 25:
                        continue
                    r2 = near(y, by[j][0], 10, 10)
                    if r2 is None or r2[3] < r[3] or mine is None:
                        continue
                    more = growth(track(y, by[j], r2))
                    if more is not None and (best is None or more - mine > best[0]):
                        best = more - mine, la, lo, y["east"], y["north"]
                f["c"] = best
        out.append(f)
    return out


def changed(d, fs, a=None, b=None, c=None, step=(0.0, 0.0)):
    """The rows with place and motion as the settings say."""
    lat, lon, east, north = (d[k].to_numpy(float).copy() for k in ("elat", "elon", "east", "north"))
    for i, f in enumerate(fs):
        if c is not None and f["c"] and f["c"][0] > c:
            lat[i], lon[i], east[i], north[i] = f["c"][1:]
            continue
        e, n = east[i], north[i]
        if a is not None and a in f["a"]:
            v = max(np.hypot(e, n), 1e-6)
            ue, un = (e / v, n / v) if v > 1 else (0.0, 0.0)
            la, lo = f["a"][a]
            lat[i], lon[i] = moved(la, lo, step[0] * ue + step[1] * un, step[0] * un - step[1] * ue)
        if b is not None and f["b"]:
            de, dn = b[0] * (f["b"][0] - e), b[0] * (f["b"][1] - n)
            k = min(1.0, b[1] / max(np.hypot(de, dn), 1e-6))
            east[i], north[i] = e + k * de, n + k * dn
    return d.assign(lat=lat, lon=lon, east=east, north=north)


def steps(d, fs, truth, a):
    """Per row with a rotation and a tornado on the ground within 15 km then: (row, km ahead, km right) from the rotation to it."""
    out = []
    for i, (x, f) in enumerate(zip(d.itertuples(), fs)):
        r = f["a"].get(a)
        v = np.hypot(x.east, x.north)
        if r is None or v <= 1:
            continue
        p = truth[x.day][0]
        k = np.flatnonzero(np.abs(p[0] - x.t) <= 60)
        if len(k):
            e, n = between(r[0], r[1], p[1][k], p[2][k])
            m = np.argmin(np.hypot(e, n))
            if np.hypot(e[m], n[m]) <= 15:
                out.append((i, (e[m] * x.east + n[m] * x.north) / v, (e[m] * x.north - n[m] * x.east) / v))
    return np.array(out).reshape(-1, 3)


def count(d, days, truth):
    """Per day: marks, right marks, right with a tornado still to come; the level set for 2.7 marks a day."""
    q = [(k, J.table(g)) for k, g in d.groupby("day")]
    begin = {k: J.prepare.run.begins(k) for k, _ in q}
    got = lambda h: [(k, x, [i for i in J.marks(x, h) if begin[k] <= x[0][i] < begin[k] + 86400]) for k, x in q]
    v = np.unique(d.score.to_numpy())
    lo, hi = 0, len(v) - 1
    while hi - lo > 1:
        m = (lo + hi) // 2
        lo, hi = (m, hi) if sum(len(i) for *_, i in got(v[m])) > GOAL * len(days) else (lo, m)
    at, out = {k: i for i, k in enumerate(days)}, np.zeros((3, len(days)))
    for k, x, i in got(v[hi]):
        points, tor = truth[k]
        for m in i:
            r = J.right(x, m, points)
            out[:, at[k]] += 1, bool(r), any(tor[z]["t0"] >= x[0][m] for z in r)
    return out


def one(a):
    return count(changed(D, F, **a), DAYS, TRUTH)


if __name__ == "__main__":
    work, folder, listed, *out = sys.argv[1:]
    DAYS = sorted(open(listed).read().split())
    J.prepare.sources(work, DAYS)
    tor = J.prepare.tornadoes(work)
    d = pd.read_parquet(f"{folder}/rows.parquet").assign(id=lambda q: q.storm.astype(str))
    d["row"] = np.arange(len(d))
    TRUTH = {}
    for k in DAYS:
        b = J.prepare.run.begins(k)
        near_ = [q for q in tor if q["t1"] > b - 7200 and q["t0"] < b + 93600]
        TRUTH[k] = J.path(near_), near_
    ls = looks(folder)
    with Pool(4) as p:
        F = [f for x in p.imap(facts, [(k, g, {q: v for q, v in ls.items() if q[0] == k}) for k, g in d.groupby("day")], 4) for f in x]
    D = d.set_index("row").loc[[f["row"] for f in F]].reset_index()
    D["t"] = D.t.astype(float)
    print(len(DAYS), "days;", len(D), "rows; with a rotation of 10 m/s within 10 km", sum((10, 10) in f["a"] for f in F), "; with a track", sum(f["b"] is not None for f in F), "; with a stronger neighbor", sum(f["c"] is not None for f in F), flush=True)
    folds = np.array([P.fold(k) for k in DAYS])
    may = np.array([[P.apart(k, f) for k in DAYS] for f in range(5)])
    day = D.day.map({k: i for i, k in enumerate(DAYS)}).to_numpy()
    st = {a: steps(D, F, TRUTH, a) for a in SET_A}
    step = {(a, f): tuple(np.median(st[a][may[f][day[st[a][:, 0].astype(int)]]][:, 1:], 0)) for a in SET_A for f in range(5)}
    todo = [{}] + [{"a": a, "step": step[a, f]} for a in SET_A for f in range(5)] + [{"b": b} for b in SET_B] + [{"c": c} for c in SET_C]
    with Pool(4) as p:
        got = dict(zip(map(repr, todo), p.map(one, todo, 1)))
        base, pick, parts = got["{}"], [], {}
        for f in range(5):
            best = lambda opts: max(opts, key=lambda o: got[repr(o)][1][may[f]].sum())
            pick.append((best([{"a": a, "step": step[a, f]} for a in SET_A]), best([{"b": b} for b in SET_B]), best([{"c": c} for c in SET_C])))
        ways = {"a": [x[0] for x in pick], "b": [x[1] for x in pick], "c": [x[2] for x in pick]}
        ways |= {"a+b": [x[0] | x[1] for x in pick], "a+b+c": [x[0] | x[1] | x[2] for x in pick], "a+c": [x[0] | x[2] for x in pick], "b+c": [x[1] | x[2] for x in pick]}
        more = [w for n in ("a+b", "a+b+c", "a+c", "b+c") for w in ways[n]]
        got |= dict(zip(map(repr, more), p.map(one, more, 1)))
    n = np.array([sum(q["day"] == k for q in tor) for k in DAYS])
    big = np.argsort(-n, kind="stable")[:3]
    J.DRAWS = 10000
    w = J.draws(DAYS)
    res = {"marks": base[0].sum(), "right": base[1].sum(), "to come": base[2].sum(), "biggest": [DAYS[i] for i in big], "steps": {str(a): np.median(st[a][:, 1:], 0).round(1).tolist() + [len(st[a])] for a in SET_A}, "all settings": {k: int(v[1].sum()) for k, v in got.items()}}
    print("today:", {k: int(res[k]) for k in ("marks", "right", "to come")}, "; from the rotation to a tornado on the ground, km ahead and right:", res["steps"])
    print("settings picked by fold:", [[{k: v for k, v in o.items() if k != "step"} for o in x] for x in pick])
    for name, opts in ways.items():
        new = np.zeros_like(base)
        for f, o in enumerate(opts):
            new[:, folds == f] = got[repr(o)][:, folds == f]
        e = new - base
        r = e[1] @ w
        rest = np.delete(e, big, 1)
        res[name] = {"more right": int(e[1].sum()), "95": np.percentile(r, [2.5, 97.5]).round().tolist(), "without the 3 biggest days": int(rest[1].sum()), "to come": int(e[2].sum()), "marks": int(new[0].sum()), "on 100 marks": round(100 * e[1].sum() / base[0].sum(), 2), "of 100 right": round(100 * e[1].sum() / base[1].sum(), 1)}
        print(f"{name:6s}", res[name], flush=True)
    if out:
        json.dump(res, open(out[0], "w"), indent=1, default=float)
