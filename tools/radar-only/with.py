"""
The list "with" of RADAR-ONLY.md: the 30 numbers in one learned step on top of "without", the marks at idea 31's place. Learned and counted on `teach` only.

  python with.py power    <work> <rows> <folder of without.py> <folder of ideas.py>             the rehearsal with dealt-out values, 200 rounds; the real numbers aren't counted
                                                                                  STILL=1: numbers dealt, marks left at today's place (the keeper, 05:02 UTC)
  python with.py brake    <work> <rows> <folder of without.py> <folder of ideas.py> <out>       once: both lists on left-out folds, for gain.py; beside it, deciding
                                                                                  nothing, the numbers alone and the place alone

The step: log odds of "without" + the sum of weight x number. A number is (value - middle) / (distance of its quartiles; 1 where they are the same, as for debris), cut at 3 either way, both measured
on the days that teach; missing is 0. Loss: sum of the log loss + strength / 2 x sum of the squared weights; the strength (10, 100, 1,000, 10,000) with the
lowest loss on left-out folds ("right" is always learned at today's place, so that weights and place stay apart), the stronger one within 0.01 of 100. Rows: first chance at the reading border and "without" at its counting border or above.
A round deals every storm the numbers and the found rotation (as km ahead and to the right of the expected place) of another storm of the same season
whose highest chance lies in the same step of 0.3 log odds, row by row from its beginning; if that one is shorter, its last row again.
"""
import json
import os
import sys
import time
from multiprocessing import Pool

import numpy as np
import pandas as pd

import rows as R
import stand_in as S
import chains
import which_days as D
import train as T
from ideas import KM, NUMBERS, READING

GOAL, STRENGTHS, ROUNDS, DRAWS = 2.7, (10.0, 100.0, 1000.0, 10000.0), 200, 10000
lo = lambda p: np.log(np.clip(p, 1e-5, 1 - 1e-5) / (1 - np.clip(p, 1e-5, 1 - 1e-5)))
expit = lambda z: 1 / (1 + np.exp(-np.clip(z, -35, 35)))


def day(a):
    d, folder, without, ideas, tor = a
    if not os.path.exists(f"{without}/second/{d}.parquet"):
        return None  # a day without a row at 0.004
    w = pd.read_parquet(f"{without}/second/{d}.parquet")
    q = S.J.at_tornado(pd.read_parquet(f"{folder}/{d}.parquet", columns=["storm", "t", "lat", "lon", "east", "north"]).iloc[w.row].reset_index(drop=True))
    q = q.assign(row=w.row, first=w["first"], second=w.second, day=d, t=q.t + R.CALC_S)
    q["y"] = chains.right(tor, *(q[c].to_numpy() for c in ("t", "lat", "lon", "east", "north")))
    f = f"{ideas}/{d}.parquet"
    if os.path.exists(f):
        q = q.merge(pd.read_parquet(f, columns=["row", *NUMBERS, "lat31", "lon31"]), on="row", how="left", validate="one_to_one")
    v = np.hypot(q.east, q.north).to_numpy()
    e, n = np.where(v > 1, q.east / np.maximum(v, 1e-9), 0), np.where(v > 1, q.north / np.maximum(v, 1e-9), 0)
    if "lat31" in q:
        x, y = (q.lon31 - q.lon) * KM * np.cos(np.radians(q.lat)), (q.lat31 - q.lat) * KM
        q["ahead"], q["side"] = np.where(v > 1, x * e + y * n, x), np.where(v > 1, x * n - y * e, y)
    return q


class Data:
    def __init__(self, work, folder, without, ideas):
        self.days, tor = D.may_know(D.TEACH), D.tornadoes(work)
        self.begin = {d: S.J.prepare.run.begins(d) for d in self.days}
        self.tor = {d: [q for q in tor if q["t1"] > b - 7200 and q["t0"] < b + 93600] for d, b in self.begin.items()}
        self.many = np.array([sum(q["day"] == d for q in tor) for d in self.days], float)
        with Pool(4) as p:
            self.q = pd.concat(p.map(day, [(d, folder, without, ideas, self.tor[d]) for d in self.days], chunksize=8), ignore_index=True)
        self.border = json.load(open(f"{without}/without.json"))["counting border"]
        q = self.q
        self.on = ((q["first"] >= READING) & (q.second >= self.border)).to_numpy()
        self.fold = q.day.map(T.fold).to_numpy()
        apart = {d: [T.apart(d, f) for f in range(5)] for d in self.days}
        self.apart = np.array([apart[d] for d in q.day])
        self.base = lo(q.second.to_numpy(float))


def fit(x, off, y, s):
    """Newton's way to the lowest loss; no constant."""
    w = np.zeros(x.shape[1])
    for _ in range(30):
        p = expit(off + x @ w)
        g = x.T @ (p - y) + s * w
        step = np.linalg.solve((x * (p * (1 - p))[:, None]).T @ x + s * np.eye(len(w)), g)
        w -= step
        if np.abs(step).max() < 1e-6:
            break
    return w


def scaled(x, teach):
    a, m, b = np.nanpercentile(x[teach], [25, 50, 75], axis=0)
    return np.nan_to_num(np.clip((x - m) / np.where(b > a, b - a, 1.0), -3, 3), nan=0.0), m, b - a


def learn(x, off, y, fold, apart):
    """The left-out chances (log odds), the strength, the weights of each fold."""
    loss, held, ws = {}, {}, {}
    z = [scaled(x, apart[:, f])[0] for f in range(5)]
    for s in STRENGTHS:
        h, ws[s] = off.copy(), []
        for f in range(5):
            k, o = apart[:, f], fold == f
            w = fit(z[f][k], off[k], y[k], s)
            h[o] += z[f][o] @ w
            ws[s].append(w)
        held[s], loss[s] = h, float((np.logaddexp(0, h) - y * h).sum())
    low = min(loss.values())
    s = max(k for k in STRENGTHS if loss[k] <= low * 1.0001)
    return held[s], s, np.array(ws[s]), loss


def marks(data, q, score, y):
    """Right marks a day at 2.7 marks a day on all days together, by the judge's own marks."""
    q = q.assign(score=score, right=y, id=q.storm.astype(str))
    q = q[q.score >= np.partition(score, -min(len(score), 90 * len(data.days)))[-min(len(score), 90 * len(data.days))]]
    q = q.sort_values(["day", "t", "score", "id"], ascending=[True, True, False, True], kind="stable")
    t = [(data.begin[d], S.J.table(g), g.right.to_numpy()) for d, g in q.groupby("day")]
    at = {d: i for i, d in enumerate(data.days)}
    where = [at[d] for d, _ in q.groupby("day")]

    def begun(h):
        got = []
        for b, z, _ in t:
            i = np.array(S.J.marks(z, h), int)
            got.append(i[(z[0][i] >= b) & (z[0][i] < b + 86400)] if len(i) else i)
        return got

    v = np.unique(q.score.to_numpy())
    a, b, goal = 0, len(v) - 1, GOAL * len(data.days)
    while b - a > 1:
        m = (a + b) // 2
        a, b = (m, b) if sum(map(len, begun(v[m]))) > goal else (a, m)
    out = np.zeros((2, len(data.days)))
    for k, i, (_, _, r) in zip(where, begun(v[b]), t):
        out[:, k] = len(i), r[i].sum()
    return out, v[b]


def lists(data, x, ahead, side):
    """Both lists' rows: with's chance and place. x: numbers of the rows that are on."""
    q, on = data.q, data.on
    h, s, w, loss = learn(x, data.base[on], q.y.to_numpy(float)[on], data.fold[on], data.apart[on])
    score, n = data.base.copy(), q.copy()
    score[on] = h
    v = np.hypot(q.east, q.north).to_numpy()[on]
    e, m = np.where(v > 1, q.east[on] / np.maximum(v, 1e-9), 0), np.where(v > 1, q.north[on] / np.maximum(v, 1e-9), 0)
    dx, dy = np.where(v > 1, ahead * e + side * m, ahead), np.where(v > 1, ahead * m - side * e, side)
    dx, dy = np.nan_to_num(dx, nan=0.0), np.nan_to_num(dy, nan=0.0)
    la, lon = q.lat.to_numpy(float).copy(), q.lon.to_numpy(float).copy()
    lon[on] += dx / (KM * np.cos(np.radians(la[on])))
    la[on] += dy / KM
    n["lat"], n["lon"] = la, lon
    y = q.y.to_numpy(bool).copy()
    k = np.flatnonzero(on)[(dx != 0) | (dy != 0)]
    for d, g in n.iloc[k].groupby("day"):
        y[g.index] = chains.right(data.tor[d], *(g[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north")))
    return n, score, y, s, w, loss


def deal(data, seed):
    """For each row that is on: the row whose numbers it gets."""
    q = data.q[data.on]
    name = q.day + "/" + q.storm.astype(str)
    key = pd.factorize(name)[0]
    order = np.lexsort((q.t.to_numpy(), key))
    begins = np.r_[0, np.flatnonzero(np.diff(key[order])) + 1, len(order)]
    top = np.maximum.reduceat(data.base[data.on][order], begins[:-1])
    season = (q.day.str[5:7].astype(int).to_numpy()[order][begins[:-1]] % 12) // 3
    group = pd.factorize(pd.Series(season).astype(str) + "/" + pd.Series(np.floor(top / 0.3).astype(int)).astype(str))[0]
    rng, giver = np.random.default_rng(seed), np.arange(len(top))
    for g in np.unique(group):
        k = np.flatnonzero(group == g)
        if len(k) > 1:  # a ring in random order: nobody keeps their own
            k = rng.permutation(k)
            giver[k] = np.roll(k, 1)
        else:  # alone in its step: a storm of the same season next to it in chance
            o = np.flatnonzero((season == season[k[0]]) & (np.arange(len(top)) != k[0]))
            giver[k] = o[np.abs(top[o] - top[k[0]]).argmin()]
    src = np.empty(len(q), int)
    for i, g in enumerate(giver):
        a, b, c, d = begins[i], begins[i + 1], begins[g], begins[g + 1]
        src[order[a:b]] = order[np.minimum(np.arange(b - a) + c, d - 1)]
    return src


_d = None


def round_(seed):
    data = _d
    q = data.q[data.on]
    src = deal(data, seed)
    go = 0.0 if os.environ.get("STILL") else 1.0  # b) of the rehearsal: the marks stay at today's place
    n, score, y, s, w, _ = lists(data, q[NUMBERS].to_numpy(float)[src], go * q.ahead.to_numpy(float)[src], go * q.side.to_numpy(float)[src])
    return marks(data, n, score, y)[0][1], s


if __name__ == "__main__":
    what, work, folder, without, ideas, *more = sys.argv[1:]
    a = time.time()
    _d = data = Data(work, folder, without, ideas)
    print(len(data.q), "rows,", int(data.on.sum()), "at both borders on", data.q[data.on].day.nunique(), "days,", int(data.q.y[data.on].sum()), "of them right;", round(time.time() - a), "s", flush=True)
    if what == "power":
        old, h = marks(data, data.q, data.base, data.q.y.to_numpy(bool))
        S.J.DRAWS = DRAWS
        W, big = S.J.draws(data.days), np.argsort(-data.many, kind="stable")[:3]
        rounds = int(os.environ.get("ROUNDS", ROUNDS))
        with Pool(4) as p:
            r = p.map(round_, range(rounds), chunksize=1)
        diff = np.array([x - old[1] for x, _ in r])
        spans = np.percentile(diff @ W, [0.15, 2.5], axis=1)
        rest = diff.copy()
        rest[:, big] = 0
        also = rest.sum(1) > 0
        say = {"rounds": rounds, "without: marks, right": [int(v) for v in old.sum(1)], "difference in right marks, 5, 50 and 95 of 100 rounds": np.percentile(diff.sum(1), [5, 50, 95]).tolist(),
               "wins, of 100, by the 99.7% range": float(100 * ((spans[0] > 0) & also).mean()), "by the 95% range": float(100 * ((spans[1] > 0) & also).mean()),
               "would pass the brake (18 and more), of 100": float(100 * (diff.sum(1) >= 18).mean()), "strengths": pd.Series([s for _, s in r]).value_counts().to_dict()}
        print(json.dumps(say, indent=1), round(time.time() - a), "s")
    elif what == "brake":
        out, q = more[0], data.q[data.on]
        os.makedirs(out, exist_ok=True)
        n, score, y, s, w, loss = lists(data, q[NUMBERS].to_numpy(float), q.ahead.to_numpy(float), q.side.to_numpy(float))
        C = ["day", "t", "lat", "lon", "east", "north", "score", "id"]
        data.q.assign(score=data.base, id=data.q.storm.astype(str))[C].to_parquet(f"{out}/without.parquet", index=False)
        n.assign(score=score, id=n.storm.astype(str))[C].to_parquet(f"{out}/with.parquet", index=False)
        old, new = marks(data, data.q, data.base, data.q.y.to_numpy(bool))[0], marks(data, n, score, y)[0]
        today = data.q.y.to_numpy(bool)
        n.assign(score=data.base, id=n.storm.astype(str))[C].to_parquet(f"{out}/place-alone.parquet", index=False)
        data.q.assign(score=score, id=data.q.storm.astype(str))[C].to_parquet(f"{out}/numbers-alone.parquet", index=False)
        json.dump({"strength": s, "loss on left-out folds": loss, "weights, mean of the folds": dict(zip(NUMBERS, w.mean(0).round(3).tolist())), "same sign in all folds": [k for k, v in zip(NUMBERS, w.T) if abs(np.sign(v).sum()) == 5]}, open(f"{out}/step.json", "w"), indent=1)
        print("without: marks, right", old.sum(1), "with:", new.sum(1), "difference", new[1].sum() - old[1].sum())
        print("beside it: numbers alone", marks(data, data.q, score, today)[0][1].sum() - old[1].sum(), "place alone", marks(data, n, data.base, y)[0][1].sum() - old[1].sum())
