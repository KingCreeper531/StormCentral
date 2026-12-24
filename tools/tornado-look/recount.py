"""A second count of the strong level on the random days, written separately from score.py: python recount.py <work>"""
import datetime as dt
import glob
import json
import os
import sys

import numpy as np
import pandas as pd

import proof_draw

HERE = os.path.dirname(os.path.abspath(__file__))
STRONG = proof_draw.frozen()["strong_threshold"]


def distance(la1, lo1, la2, lo2):
    x, y = np.radians(lo2 - lo1) * np.cos(np.radians((la1 + la2) / 2)), np.radians(la2 - la1)
    return 6371 * np.hypot(x, y)


def storm_at(g, t):
    s = g.t.to_numpy(float)
    i = np.searchsorted(s, t)
    if 0 < i < len(g):
        u, a, b = (t - s[i - 1]) / max(1, s[i] - s[i - 1]), g.iloc[i - 1], g.iloc[i]
        return a.lat * (1 - u) + b.lat * u, a.lon * (1 - u) + b.lon * u
    c = g.iloc[0 if i == 0 else -1]
    d = t - c.t
    return c.lat + c.v * d / 111.195, c.lon + c.u * d / 111.195 / np.cos(np.radians(c.lat))


def right(g, begin, tornadoes):
    for q in tornadoes:
        for t in np.unique(np.r_[np.arange(q["t0"], q["t1"] + 1, 30), q["t1"]]):
            on = [p for p in q["pieces"] if p[0] <= t <= p[1]]
            if on and begin - 300 <= t <= begin + 1800:
                t0, t1, a0, o0, a1, o1 = on[-1][:6]
                f = 0 if t1 == t0 else (t - t0) / (t1 - t0)
                if distance(a0 + (a1 - a0) * f, o0 + (o1 - o0) * f, *storm_at(g, t)) <= 10:
                    return True
    return False


def main(work):
    start, up, net = {}, {}, {}
    for f in glob.glob(f"{work}/vol??.json"):
        for j in json.load(open(f)):
            for c in j["cells"]:
                start[c[0]] = j["start"]
                up[c[0]] = [u for i, u in enumerate(j["l3_up"]) if u and (i > 1 or u - j["start"] <= 720)]
    for f in glob.glob(f"{work}/vol??/*.jsonl"):
        for line in open(f):
            r = json.loads(line)
            if "scores" in r and all(r["guided"]):
                net.update(r["scores"])
    tor, _ = proof_draw.tornadoes(work)
    marks = good = 0
    for d in json.load(open(os.path.join(HERE, "proof-draw.json")))["days"]:
        b = dt.datetime.fromisoformat(d + "T12:00+00:00").timestamp()
        e = pd.read_parquet(f"{work}/st/{d}.parquet")
        e["k"] = [f"{d}/{i}" for i in e.index]
        e = e[e.k.isin(start) & (e.t >= b - 2700) & (e.t <= b + 87300)]
        e = e.assign(p=e.k.map(net).fillna(0), r=[max([start[k] + 420, *up[k]]) + 30 for k in e.k])
        here = [q for q in tor if q["t1"] > b - 7200 and q["t0"] < b + 93600]
        for _, g in e.sort_values("t").groupby("storm"):
            end = -np.inf
            for t in sorted(g[g.p >= STRONG].r):
                if t > end:
                    end = t + 1800
                    if b <= t < b + 86400:
                        marks += 1
                        good += right(g, t, here)
    print(marks, "marks,", good, "right")


if __name__ == "__main__":
    main(sys.argv[1])
