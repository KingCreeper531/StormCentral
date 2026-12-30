"""
Try 6 (PACKAGE.md): the package on top of version 2, on left-out folds of the 308 days.

  RADAR=… python try6_brake.py rehearse <out of try6_match.py> <folder with events/> <rounds>       twice: with the other storm's place, and with version 2's own
  RADAR=… python try6_brake.py count    <out of try6_match.py> <folder with events/> <out> [at least so many tornadoes of 100, 1]
  MADE_UP=<seed> in front: tornadoes that are drawn from the rows, to try the program without any outcome
"""
import glob
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

sys.path.insert(0, os.environ["RADAR"])
import importlib  # noqa: E402

import stand_in as S  # noqa: E402
import chains  # noqa: E402
import train as T  # noqa: E402
from ideas import KM, NUMBERS  # noqa: E402

W = importlib.import_module("with")
HERE = os.path.dirname(os.path.abspath(__file__))
STEP = json.load(open(os.path.join(os.environ["RADAR"], "frozen", "step.json")))["with"]
DAYS = sorted(open(os.path.join(HERE, "days-308.txt")).read().split())
BORDER, STRENGTH, GOAL = 0.11746, 1000.0, 2.7 * len(DAYS)
assert STEP["numbers"] == NUMBERS and STEP["strength"] == STRENGTH and len(DAYS) == 308
lab = lambda p: np.log(np.clip(p, 1e-5, 1 - 1e-5) / (1 - np.clip(p, 1e-5, 1 - 1e-5)))
KINDS = ("marks", "right", "to come", "found", "before touchdown", "EF2 found")


def scale(x):
    m, w = np.array(STEP["middle"]), np.array(STEP["width"])
    return np.nan_to_num(np.clip((x - m) / np.where(w > 0, w, 1.0), -3, 3), nan=0.0)


def truth(folder, q):
    if os.environ.get("MADE_UP"):
        r = np.random.default_rng(int(os.environ["MADE_UP"]))
        k = q[q.score > 0.1].sample(700, random_state=int(os.environ["MADE_UP"]), weights="score")
        tor = []
        for n, x in enumerate(k.itertuples()):
            t0 = int(x.t + r.uniform(-600, 1500))
            la, lo = x.lat + x.north * (t0 - x.t) / 1000 / KM, x.lon + x.east * (t0 - x.t) / 1000 / KM / np.cos(np.radians(x.lat))
            tor.append(dict(t0=t0, t1=t0 + 300, ef=int(r.integers(0, 4)), id=str(n), lat=la, lon=lo, pieces=[[t0, t0 + 300, la, lo, la, lo, 0, str(n)]], day=x.day))
        return tor
    import objects as O
    import truth as t

    tor = t.tornadoes(sorted(f"{folder}/events/{y}.csv.gz" for y in (2023, 2024, 2025)))
    for x in tor:
        x["day"] = O.day_of(x["t0"])
    return [x for x in tor if x["day"] in set(DAYS)]


class Data:
    def __init__(self, table, folder):
        q = pd.read_parquet(table).sort_values(["day", "t", "id"], kind="stable", ignore_index=True)
        self.begin = {d: S.J.prepare.run.begins(d) for d in DAYS}
        self.tor = truth(folder, q)
        self.near = {d: [x for x in self.tor if x["t1"] > b - 7200 and x["t0"] < b + 93600] for d, b in self.begin.items()}
        self.path = {d: S.J.path(v) for d, v in self.near.items()}
        self.base, self.on = lab(q.score.to_numpy(float)), (q.score >= BORDER).to_numpy()
        y = np.zeros(len(q))
        for d, g in q[self.on].groupby("day"):  # "right" is learned at version 2's place, so that weights and place stay apart
            y[g.index] = chains.right(self.near[d], *(g[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north")))
        self.y, self.q = y, q
        o = q[self.on]
        apart = {d: [T.apart(d, f) for f in range(5)] for d in DAYS}
        self.fold, self.apart = o.day.map(T.fold).to_numpy(), np.array([apart[d] for d in o.day])
        self.x = scale(o[NUMBERS].to_numpy(float))
        v = np.hypot(o.east, o.north).to_numpy(float)
        self.e, self.n = np.where(v > 1, o.east / np.maximum(v, 1e-9), 0), np.where(v > 1, o.north / np.maximum(v, 1e-9), 1)
        dx, dy = (o.lon31 - o.lon) * KM * np.cos(np.radians(o.lat)), (o.lat31 - o.lat) * KM
        self.ahead, self.side = (dx * self.e + dy * self.n).to_numpy(float), (dx * self.n - dy * self.e).to_numpy(float)

    def list(self, x, ahead, side):
        """The new list: the step's chance, learned without each day's fold, and the places."""
        off, y, h, ws = self.base[self.on], self.y[self.on], self.base[self.on].copy(), []
        for f in range(5):
            k, o = self.apart[:, f], self.fold == f
            ws.append(W.fit(x[k], off[k], y[k], STRENGTH))
            h[o] += x[o] @ ws[-1]
        n, z = self.q[["n", "day", "t", "lat", "lon", "east", "north", "id"]].copy(), self.base.copy()
        z[self.on] = h
        dx, dy = np.nan_to_num(ahead * self.e + side * self.n), np.nan_to_num(ahead * self.n - side * self.e)
        la, lo = n.lat.to_numpy(float).copy(), n.lon.to_numpy(float).copy()
        lo[self.on] += dx / (KM * np.cos(np.radians(la[self.on])))
        la[self.on] += dy / KM
        return n.assign(lat=la, lon=lo, score=z), np.array(ws)

    def count(self, n):
        """By the common judge's marks, at the level that makes 2.7 marks a day: KINDS × days."""
        cut = np.sort(n.score.to_numpy())[-min(len(n), 90 * len(DAYS))]
        t = {d: S.J.table(g) for d, g in n[n.score >= cut].groupby("day")}
        inside = lambda z, d, i: [k for k in i if self.begin[d] <= z[0][k] < self.begin[d] + 86400]
        v = np.unique(n.score[n.score >= cut])
        a, b = 0, len(v) - 1
        while b - a > 1:
            m = (a + b) // 2
            a, b = (m, b) if sum(len(inside(z, d, S.J.marks(z, v[m]))) for d, z in t.items()) > GOAL else (a, m)
        out = np.zeros((len(KINDS), len(DAYS)))
        for d, z in t.items():
            tor, first, k = self.near[d], {}, DAYS.index(d)
            for i in S.J.marks(z, v[b]):
                r = S.J.right(z, i, self.path[d]) if len(tor) else []
                if self.begin[d] <= z[0][i] < self.begin[d] + 86400:
                    out[:3, k] += 1, bool(r), any(tor[x]["t0"] >= z[0][i] for x in r)
                for x in r:
                    first[x] = min(first.get(x, np.inf), z[0][i])
            mine = [x for x in first if tor[x]["day"] == d]
            out[3:, k] = len(mine), sum(first[x] < tor[x]["t0"] for x in mine), sum(tor[x]["ef"] >= 2 for x in mine)
        return out, float(v[b])

    def passes(self, new, old, least):
        many = np.array([sum(x["day"] == d for x in self.tor) for d in DAYS], float)
        rest = np.ones(len(DAYS))
        rest[np.argsort(-many, kind="stable")[:3]] = 0
        d = new - old
        return {
            f"tornadoes with a right mark before touchdown, at least {least:g} of 100 more ({d[4].sum():+.0f} of {len(self.tor)})": d[4].sum() >= least * len(self.tor) / 100,
            f"above zero without the three biggest days ({(d[4] * rest).sum():+.0f})": (d[4] * rest).sum() > 0,
            f"right marks in all don't fall ({d[1].sum():+.0f})": d[1].sum() >= 0,
            f"no fewer of EF2 and stronger found ({d[5].sum():+.0f})": d[5].sum() >= 0,
        }


def one(a):
    seed, still = a
    d = DATA
    q = d.q[d.on]
    # whose numbers: another storm of the same season with the same highest chance of version 2 (with.py's own dealing)
    class Like:
        pass

    k = Like()
    k.q, k.on, k.base = q.assign(storm=q.id).reset_index(drop=True), np.ones(len(q), bool), d.base[d.on]
    src = W.deal(k, seed)
    n, _ = d.list(d.x[src], 0 * d.ahead[src] if still else d.ahead[src], 0 * d.side[src] if still else d.side[src])
    new = d.count(n)[0]
    return new, (new - OLD)[4].sum()


if __name__ == "__main__":
    what, table, folder, *a = sys.argv[1:]
    DATA = d = Data(table, folder)
    old_list = d.q[["n", "day", "t", "lat", "lon", "east", "north", "id"]].assign(score=d.base)
    OLD, level = d.count(old_list)
    print(len(d.tor), "tornadoes,", sum(x["ef"] >= 2 for x in d.tor), "of EF2 and stronger;", d.on.sum(), "rows from the border on")
    if what == "rehearse":
        rounds = int(a[0])
        with Pool(4) as p:
            for still, name in ((False, "with the other storm's place"), (True, "at version 2's own place")):
                r = p.map(one, [(s, still) for s in range(rounds)], chunksize=1)
                diff = np.array([x for _, x in r])
                for least in (1, 1.5, 2, 2.5, 3, 4):
                    ok = 100 * np.mean([all(d.passes(n, OLD, least).values()) for n, _ in r])
                    print(f"{name}: at least {least:g} of 100 more: {ok:.1f} of 100 rounds pass" + (f"; difference, 5, 50, 95 of 100 rounds: {np.percentile(diff, [5, 50, 95])}" if least == 1 else ""), flush=True)
                    if ok <= 5:
                        break
    else:
        out, least = a[0], float(a[1]) if len(a) > 1 else 1.0
        os.makedirs(out, exist_ok=True)
        lists = {"version 2": (OLD, level)}
        n, ws = d.list(d.x, d.ahead, d.side)
        lists["with the package"] = d.count(n)
        n.to_parquet(f"{out}/with-package.parquet", index=False)
        old_list.to_parquet(f"{out}/version-2.parquet", index=False)
        nets = [NUMBERS.index(k) for k in ("A", "W")]
        for name, keep in (("without networks A and W", [k for k in range(len(NUMBERS)) if k not in nets]), ("A and W alone", nets)):
            x = np.zeros_like(d.x)
            x[:, keep] = d.x[:, keep]
            lists[name] = d.count(d.list(x, d.ahead, d.side)[0])
        lists["only the numbers"] = d.count(d.list(d.x, 0 * d.ahead, 0 * d.side)[0])
        lists["only the place"] = d.count(d.list(0 * d.x, d.ahead, d.side)[0])
        for k, (v, h) in lists.items():
            print(f"{k}: level {h:.4f};", ", ".join(f"{a} {int(b)}" for a, b in zip(KINDS, v.sum(1))))
        S.J.DRAWS = 10000
        w = S.J.draws(DAYS)
        for k in list(lists)[1:]:
            e = lists[k][0] - OLD
            print(f"{k} less version 2:", "; ".join(f"{KINDS[i]} {e[i].sum():+.0f}, 90% {np.percentile(e[i] @ w, 5):+.0f} to {np.percentile(e[i] @ w, 95):+.0f}" for i in (4, 1, 2)))
        print("weights, mean of the folds:", dict(zip(NUMBERS, ws.mean(0).round(3).tolist())))
        r = d.passes(lists["with the package"][0], OLD, least)
        for k, v in r.items():
            print("  yes" if v else "  NO ", k)
        print("TRY 6:", "the package goes on" if all(r.values()) else "the package stays out, whole")
