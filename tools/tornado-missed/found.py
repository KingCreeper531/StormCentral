"""
Every tornado of the days, whether each path's marks are right about it, and the highest chance each gave where a mark would have been right.

  python found.py <code> <work> <path 1 newer.parquet> <path 1 older.parquet> <path 2 folder> <days.txt> <out.parquet>

<code> is a checkout with tornado-proof (judge version 4), tornado-together, tornado-early and tornado-look side by side.
"""
import sys

import numpy as np
import pandas as pd

code, work, newer, older, two, listed, out = sys.argv[1:8]
sys.path.insert(0, f"{code}/tornado-together")
import rows  # noqa: E402
import count as C  # noqa: E402
import differ  # noqa: E402
import judge as J  # noqa: E402

GOAL = 2.7


def best(q, tor, b):
    """Per tornado: highest score of a row 30 to 0 minutes before it, and 0 to 5 after, from which a mark would be right; the row's lead."""
    x, p = J.table(q), J.path(tor)
    top = {}
    for i in range(len(x[0])):
        for j in J.right(x, i, p):
            lead = (tor[j]["t0"] - x[0][i]) / 60
            if lead >= 0 and x[5][i] > top.get(j, (0, 0))[0]:
                top[j] = x[5][i], lead
    return top


if __name__ == "__main__":
    days = open(listed).read().split()
    truth, parts = C.Truth(work), []
    b2 = rows.load(two, days)
    for name, table in (("new", newer), ("old", f"{older}#first")):
        ds = [d for d in days if (d >= "2023") == (name == "new")]
        a = rows.load(table, ds)
        w = rows.day_weights(ds, work)
        W = np.array([w[d] for d in ds])
        q = {"one": a, "two": b2[b2.day.isin(ds)]}
        h = {k: differ.threshold(C.Counted(truth, ds, v), W, GOAL) for k, v in q.items()}
        print(name, len(ds), "days, levels", h)
        by = {k: dict(tuple(v.groupby("day"))) for k, v in q.items()}
        for d in ds:
            tor, war = truth.near(d)
            got, top = {}, {}
            for k in q:
                r = by[k].get(d, q[k][:0])
                got[k] = set().union(*(m[5] for m in differ.begun(r, h[k], tor, d)))
                top[k] = best(r, tor, d)
            for j, x in enumerate(tor):
                if x["day"] != d:
                    continue
                import shapely

                at = [v for v in war if shapely.contains_xy(v["area"], x["lon"], x["lat"]) and v["t1"] > x["t0"] - 60 and v["t0"] < x["t1"] + 600]
                e = {"group": name, "day": d, "id": x["id"], "ids": ",".join(p[7] for p in x["pieces"]), "t0": x["t0"], "t1": x["t1"], "lat": x["lat"], "lon": x["lon"], "ef": x["ef"]}
                e["km"] = sum(float(C.J.truth.km(p[2], p[3], p[4], p[5])) for p in x["pieces"])
                e["warned"] = (x["t0"] - min(v["t0"] for v in at)) / 60 if at else np.nan
                for k in q:
                    e[f"{k}_found"], (e[f"{k}_top"], e[f"{k}_lead"]), e[f"{k}_level"] = j in got[k], top[k].get(j, (0.0, np.nan)), h[k]
                parts.append(e)
    t = pd.DataFrame(parts)
    t.to_parquet(out)
    t["who"] = np.select([t.one_found & t.two_found, t.one_found, t.two_found], ["both", "only 1", "only 2"], "neither")
    print(t.groupby(["group", "who"]).size().unstack(), len(t))
