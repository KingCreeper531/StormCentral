"""
The gate of RULES.md: does the second step make better marks with the networks that learned from changed storms (M) than with their rivals?

  python gate.py <folder with scores-M, -L, -W.parquet> <out.json>          the 140 choosing days
  python gate.py try <folder with moments.parquet>                          the same with invented scores, to test the code

The step is tornado-ahead's second.py: a line of idea 6's log odds and the network's score, learned in the usual folds, 3 days clear.
"""
import glob
import json
import os
import sys
import warnings

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

import far  # noqa: F401  (paths)
import base as B  # noqa: E402  isort:skip
import gain as G  # noqa: E402  isort:skip
import truth  # noqa: E402  isort:skip
from storms import RADARS  # noqa: E402  isort:skip

warnings.filterwarnings("ignore", category=FutureWarning)
J, lab = B.J, lambda x: np.log(x / (1 - x))
GOALS = (2.7, 5.0)


def rows(days):
    """Every row that idea 6 scores, where its tornado usually is, with the truth, the radar's distance and the storm's length."""
    d = pd.read_parquet(f"{B.DATA}/newer-days-both.parquet", columns=["day", "storm", "known", "lat", "lon", "east", "north", "first", "second6"], filters=[("day", "in", days)])
    d["day"], d["t"], d["id"] = d.day.astype(str), d.known.astype("int64") / 1000.0, d.storm.astype(str)
    for c in ("lat", "lon", "east", "north", "second6"):
        d[c] = d[c].astype(float)
    d = d[d.second6 > 0].reset_index(drop=True)
    w = pd.concat([pd.read_parquet(f, columns=["day", "_up", "_lat", "_lon", "long"]) for f in sorted(glob.glob(f"{B.DATA}/whole/*.parquet"))])
    w = w.assign(day=w.day.astype(str), t=w._up + 30.0, a=w._lat.astype(float).round(2), b=w._lon.astype(float).round(2)).drop_duplicates(["day", "t", "a", "b"])
    d = d.assign(a=d.lat.round(2), b=d.lon.round(2)).merge(w[["day", "t", "a", "b", "long"]], on=["day", "t", "a", "b"], how="left").drop(columns=["a", "b"])
    d = J.at_tornado(d)
    site = np.array([RADARS[k] for k in sorted(RADARS)], float)[:, :2]
    spot = d[["lat", "lon"]].round(2).drop_duplicates()
    spot = spot.assign(km_radar=[float(truth.km(site[:, 0], site[:, 1], a, b).min()) for a, b in zip(spot.lat, spot.lon)])
    d = d.assign(a=d.lat.round(2), b=d.lon.round(2)).merge(spot.rename(columns={"lat": "a", "lon": "b"}), on=["a", "b"], how="left").drop(columns=["a", "b"])
    y = B.labelled(d[["day", "storm", "t", "lat", "lon", "east", "north"]])
    y = y.assign(right=(y.y != 0).astype(int)).drop_duplicates(["day", "storm", "t"])
    d = d.merge(y[["day", "storm", "t", "right", "y"]], on=["day", "storm", "t"], how="left", validate="many_to_one")
    return d.assign(right=d.right.fillna(-1).astype(int), y=d.y.fillna(-1).astype(int), fold=d.day.map(B.fold))


def step(d, score):
    """Idea 6's chance, where there is a score replaced by the line of both."""
    have, new = np.isfinite(score), d.second6.to_numpy().copy()
    x, weights = np.c_[lab(np.clip(d.second6, 1e-5, 1 - 1e-5)), np.nan_to_num(score)], []
    far_from = {(q, k): B.apart(q, k) for q in d.day.unique() for k in range(5)}
    for k in range(5):
        learn = have & (d.right >= 0).to_numpy() & np.array([far_from[q, k] for q in d.day])
        judge = have & (d.fold == k).to_numpy()
        m = LogisticRegression(C=1.0, max_iter=1000).fit(x[learn], d.right[learn])
        weights.append(m.coef_[0].round(2).tolist())
        if judge.any():
            new[judge] = m.predict_proba(x[judge])[:, 1]
    return new, weights


class Count:
    """Marks at so many a day, one row for each, and each tornado's finders."""

    def __init__(self, days, war):
        self.days, self.war = days, war
        self.tor = B.prepare.tornadoes(B.WORK)
        self.begin = [B.prepare.run.begins(k) for k in days]
        self.near = [[q for q in self.tor if q["t1"] > b - 7200 and q["t0"] < b + 93600] for b in self.begin]
        self.w = J.draws(days)
        mine = set(days)
        self.all = [q for q in self.tor if q["day"] in mine]
        n = np.array([sum(q["day"] == k for q in self.all) for k in days], float)
        self.big = np.argsort(-n, kind="stable")[:3]

    def marks(self, d, score, goal):
        import shapely

        cut = np.quantile(score, 0.3)
        q = d.assign(score=score)[score >= cut]
        by = dict(tuple(q.groupby("day")))
        t = [J.table(by.get(k, q[:0])) for k in self.days]
        h = G.level([a for a in t if len(a[0])], [b for a, b in zip(t, self.begin) if len(a[0])], goal * len(self.days))
        out, found = [], {}
        for n, (k, a, b, near) in enumerate(zip(self.days, t, self.begin, self.near)):
            p, here = J.path(near), by.get(k, q[:0]).set_index(["t", "id"])
            for i in J.marks(a, h):
                r = [near[j] for j in J.right(a, i, p)]
                for x in r:
                    if x["day"] == k:
                        found[x["id"]] = x["ef"]
                if not b <= a[0][i] < b + 86400:
                    continue
                z = here.loc[[(a[0][i], a[6][i])]].iloc[0]
                spots = [(a[2][i], a[1][i])] + [(x["lon"], x["lat"]) for x in r]
                early = bool(r) and not any(w["t0"] <= a[0][i] < w["t1"] and any(shapely.contains_xy(w["area"], *s) for s in spots) for w in self.war)
                out.append(dict(d=n, right=bool(r), kind=G.kind(a[0][i], r) if r else "", early=early, km=float(z.km_radar), long=float(z.long), ef=max((x["ef"] for x in r), default=-2)))
        return pd.DataFrame(out), found, h


PARTS = {
    "all": lambda m: m.right,
    "to come": lambda m: m.kind == "to come",
    "on ground": lambda m: m.kind == "on ground",
    "over": lambda m: m.kind == "over",
    "early": lambda m: m.early,
    "over 80 km": lambda m: m.right & (m.km > 80),
    "up to 80 km": lambda m: m.right & (m.km <= 80),
    "under 60 km": lambda m: m.right & (m.km < 60),
    "60 to 100 km": lambda m: m.right & (m.km >= 60) & (m.km < 100),
    "over 100 km": lambda m: m.right & (m.km >= 100),
    "lone storm": lambda m: m.right & (m.long < 40),
    "line": lambda m: m.right & (m.long >= 40),
    "EF0 or unknown": lambda m: m.right & (m.ef <= 0),
    "EF1": lambda m: m.right & (m.ef == 1),
    "EF2+": lambda m: m.right & (m.ef >= 2),
}


def difference(c, a, b):
    """New minus old by day → middle, ranges, without the three biggest days."""
    n = len(c.days)
    out = {}
    for k, f in PARTS.items():
        v = np.bincount(a.d[f(a)], minlength=n) - np.bincount(b.d[f(b)], minlength=n).astype(float)
        e = v.copy()
        e[c.big] = 0
        out[k] = dict(new=int(f(a).sum()), old=int(f(b).sum()), diff=int(v.sum()), r90=np.percentile(v @ c.w, [5, 95]).tolist(), r995=np.percentile(v @ c.w, [0.25, 99.75]).tolist(), without=int(e.sum()), without90=np.percentile(e @ c.w, [5, 95]).tolist())
    return out


def pairs(d, score, low):
    """Of pairs with nearly the same chance of idea 6 (log odds within 0.1) at `low` or more: how often has the storm with a tornado to come the higher score?"""
    k = np.isfinite(score) & (d.second6 >= low).to_numpy() & (d.y >= 0).to_numpy()
    o, y, s = lab(d.second6.to_numpy()[k]), (d.y == 1).to_numpy()[k], score[k]
    order = np.argsort(o[~y])
    no, sn, won = o[~y][order], s[~y][order], []
    for a, b in zip(o[y], s[y]):
        z = sn[np.searchsorted(no, a - 0.1) : np.searchsorted(no, a + 0.1)]
        if len(z):
            won.append((z < b).mean() + (z == b).mean() / 2)
    return 100 * float(np.mean(won)), len(won)


def main(folder, out, tried=False):
    days = sorted(open(f"{B.DATA}/chosen-140.txt").read().split())
    assert len(days) == 140
    J.DRAWS = 10000
    d = rows(days)
    print(len(d), "rows; with a length", round(float(d.long.notna().mean()), 3), "; right", int((d.right == 1).sum()), flush=True)
    c = Count(days, B.prepare.warnings(B.WORK))
    key = ["day", "storm", "t"]
    versions = {"idea 6": d.second6.to_numpy()}
    raw, weights = {}, {}
    for w in "MLW":
        if tried:
            a = pd.read_parquet(f"{folder}/moments.parquet")[key]
            r = np.random.default_rng(ord(w))
            a = a.merge(d[[*key, "right"]].drop_duplicates(key), on=key, how="left")
            good = 0.8 if w == "M" else 0.0  # an invented M that knows something, rivals that know nothing
            a = a.assign(**{n: good * a.right.fillna(0) + r.normal(0, 1, len(a)) for n in ("A", "A1", "A2", "A3")})
        else:
            a = pd.read_parquet(f"{folder}/scores-{w}.parquet", columns=[*key, "A", "A1", "A2", "A3"])
        a = d[key].merge(a[[*key, "A", "A1", "A2", "A3"]].drop_duplicates(key), on=key, how="left", validate="many_to_one")
        for n in ("A", "A1", "A2", "A3"):
            v = w + n[1:]
            raw[v] = a[n].to_numpy(float)
            versions[v], weights[v] = step(d, raw[v])
    could = ((d["first"] >= 0.02) & (d.second6 >= 0.05)).to_numpy()
    print(f"{could.sum()} rows should have a score, {(could & ~np.isfinite(raw['M'])).sum()} have none; weights of idea 6 and the network by fold: M {weights['M']}, L {weights['L']}, W {weights['W']}", flush=True)
    res = {"weights": weights, "pairs": {}, "marks": {}}
    for goal in GOALS:
        got = {}
        for v, s in versions.items():
            if goal != GOALS[0] and len(v) == 2:
                continue  # single starts only at the number that decides
            m, found, h = got[v] = c.marks(d, s, goal)
            ef = [sum(lo <= e <= hi for e in found.values()) for lo, hi in ((-1, 0), (1, 1), (2, 5))]
            res["marks"][f"{v} @{goal}"] = dict(level=h, marks=len(m), found=ef, tornadoes=[sum(lo <= q["ef"] <= hi for q in c.all) for lo, hi in ((-1, 0), (1, 1), (2, 5))], **{k: int(f(m).sum()) for k, f in PARTS.items()})
            print(f"{goal} a day, {v:7s} level {h:.3f} marks {len(m)}: " + ", ".join(f"{k} {int(f(m).sum())}" for k, f in PARTS.items()) + f"; found EF0/1/2+ {ef}", flush=True)
        for a, b in (("M", "idea 6"), ("M", "L"), ("M", "W"), ("L", "idea 6"), ("W", "idea 6"), *((f"M{k}", f"{w}{k}") for k in "123" for w in "LW")):
            if a in got and b in got:
                r = difference(c, got[a][0], got[b][0])
                res[f"{a} - {b} @{goal}"] = r
                show = PARTS if len(a) == 1 else ["all", "over 80 km", "up to 80 km"]
                for k in show:
                    q = r[k]
                    print(f"  {goal} {a} - {b} {k:15s} {q['new']:4d} {q['old']:4d} {q['diff']:+4d}  90% {q['r90'][0]:+.0f} to {q['r90'][1]:+.0f}  99.5% {q['r995'][0]:+.0f} to {q['r995'][1]:+.0f}  without three {q['without']:+d} ({q['without90'][0]:+.0f} to {q['without90'][1]:+.0f})")
    half = res["marks"]["idea 6 @2.7"]["level"] / 2
    for v, s in raw.items():
        res["pairs"][v] = pairs(d, s, half)
    print(f"pairs at idea 6's chance of {half:.2f} and more (of 100, tornadic rows):", {k: (round(a, 1), n) for k, (a, n) in res["pairs"].items()})
    A = lambda a, b, k="all", w="diff": res[f"{a} - {b} @2.7"][k][w]
    best = max("LW", key=lambda w: res["marks"][f"{w} @2.7"]["all"])
    rule = {
        "1 more right marks than idea 6, L and W": all(A("M", b) > 0 for b in ("idea 6", "L", "W")),
        "2 also without the three biggest days": all(A("M", b, w="without") > 0 for b in ("idea 6", "L", "W")),
        "3 more than both rivals in two of three starts": sum(all(A(f"M{k}", f"{w}{k}") > 0 for w in "LW") for k in "123") >= 2,
        "4 to come not lower than with idea 6": A("M", "idea 6", "to come") >= 0,
        "5 within 60 km at most 3 fewer than the better rival": A("M", best, "under 60 km") >= -3,
    }
    res["rule"], res["days"] = {k: bool(v) for k, v in rule.items()}, len(days)
    for k, v in rule.items():
        print("yes" if v else "NO ", k)
    print("GATE", "PASSED" if all(rule.values()) else "NOT PASSED")
    json.dump(res, open(out, "w"), indent=1)


if __name__ == "__main__":
    if sys.argv[1] == "try":
        main(sys.argv[2], os.path.join(sys.argv[2], "tried.json"), True)
    else:
        main(*sys.argv[1:])
