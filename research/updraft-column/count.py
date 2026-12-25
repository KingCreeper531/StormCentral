"""
The count of PLAN.md.

  python count.py open <tables>            shares and the four numbers inside the first half (learned and judged in turns), to see that all is well
  python count.py once <tables> <out.json> learned on the first half, judged once on the second
"""
import datetime as dt
import json
import os
import sys

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

HERE = os.path.dirname(os.path.abspath(__file__))
IDEAS = {"A": ("mesh", 15, 0.25), "B": ("mesh", 30, 0.25), "C": ("vild", 15, 0.5), "D": ("vild", 30, 0.5)}
NEW_FILES, DRAWS, FALSE = "2025-08-05", 4000, 0.10
RIVAL = ["mesh", "vild", "mesh15", "mesh30", "vild15", "vild30", "size", "km", "summer", "spring"]
COLUMN = ["col", "col_change", "col_none"]


def load(folder, days):
    q = pd.concat([pd.read_parquet(f"{folder}/{d}.parquet") for d in days if os.path.exists(f"{folder}/{d}.parquet")], ignore_index=True)
    return prepare(q[q.day.isin(days)].reset_index(drop=True))


def prepare(q):
    when = pd.to_datetime(q.day)
    a = 2 * np.pi * when.dt.dayofyear / 365.25
    q = q.assign(month=when.dt.month, summer=-np.cos(a), spring=np.sin(a), size=np.log1p(q["size"]), seen=q.column.notna(), area=q.column)
    # A storm that has just appeared had nothing before; without a file the change is unknown and counts as none.
    for c in ("mesh", "vild"):
        for m in (15, 30):
            before = np.where(q[f"how_before{m}"] == "gone", 0, q[f"{c}_before{m}"])
            q[f"{c}{m}"] = np.nan_to_num(q[c] - before)
    q["col"], q["col_none"] = np.log1p(q.column), (q.column <= 0).astype(float)
    q["col_change"] = np.nan_to_num(q.col - np.log1p(q.column_old))
    q["block"] = [dt.date.fromisoformat(d).toordinal() // 5 for d in q.day]
    return q


def stronger(q, idea):
    """1, 0, or nan where it can't be known."""
    c, m, more = IDEAS[idea]
    how, y = q[f"how_after{m}"].to_numpy(), np.full(len(q), np.nan)
    there = np.isin(how, ("number", "place")) & np.isfinite(q[f"{c}_after{m}"].to_numpy(float))
    y[there] = (q[f"{c}_after{m}"] - q[c] >= more - 1e-6).to_numpy()[there]
    y[how == "gone"] = 0
    y[~np.isfinite(q[c].to_numpy(float))] = np.nan
    if c == "vild":
        y[(q.day >= NEW_FILES).to_numpy()] = np.nan
    return y


def inputs(q, names):
    x = q[names].to_numpy(float)
    x = np.where(np.isfinite(x), x, 0.0)
    own = [i for i, n in enumerate(names) if n not in ("summer", "spring", "col_none")]
    return np.c_[x, x[:, own] ** 2]


class Line:
    def __init__(self, q, y, names):
        x = inputs(q, names)
        self.names, self.m, self.s = names, x.mean(0), np.maximum(x.std(0), 1e-6)
        self.lr = LogisticRegression(max_iter=2000).fit(np.clip((x - self.m) / self.s, -6, 6), y)

    def __call__(self, q):
        return self.lr.decision_function(np.clip((inputs(q, self.names) - self.m) / self.s, -6, 6))


def fake(q, seed):
    """Another storm's column: another day, about the same liquid water and distance."""
    r = np.random.default_rng(seed)
    out, seen = q.copy(), np.flatnonzero(q.seen)
    strong = q.vild.fillna(q.mesh)
    key = pd.qcut(strong.iloc[seen], 10, labels=False, duplicates="drop").to_numpy() * 3 + np.digitize(q.km.iloc[seen], (60, 120))
    day = q.day.to_numpy()
    for k in np.unique(key):
        i = seen[key == k]
        j = r.permutation(i)
        for _ in range(20):
            same = day[i] == day[j]
            if not same.any():
                break
            w = np.flatnonzero(same)
            o = r.integers(0, len(i), len(w))
            j[w], j[o] = j[o].copy(), j[w].copy()
        out.loc[i, COLUMN + ["area"]] = q.loc[j, COLUMN + ["area"]].to_numpy()
    return out


def called(s, y, w, rate=FALSE):
    """Of 100 storms that get stronger, how many lie above the level with so many false alarms; w: weights, one column a draw."""
    o = np.argsort(-s, kind="stable")
    y, w = y[o], w[o]
    no, yes = np.cumsum(w * (1 - y)[:, None], 0), np.cumsum(w * y[:, None], 0)
    k = (no <= rate * no[-1]).sum(0)
    return 100 * np.where(k > 0, np.take_along_axis(yes, np.maximum(k - 1, 0)[None], 0)[0], 0) / np.maximum(yes[-1], 1e-9)


def weights(q, seed=1, draws=DRAWS):
    b, i = np.unique(q.block, return_inverse=True)
    r = np.random.default_rng(seed).multinomial(len(b), np.full(len(b), 1 / len(b)), draws)
    return np.c_[np.ones(len(q)), r[:, i].T.astype(float)]


def judged(q, y, scores, rate=FALSE, w=None):
    w = weights(q) if w is None else w
    r = {k: called(s, y, w, rate) for k, s in scores.items()}
    span = lambda a: [round(float(v), 1) for v in np.percentile(a[1:], [2.5, 97.5])]
    d = r["column"] - r["rival"]
    out = {"rows": len(q), "stronger": int(y.sum()), "days": int(q.day.nunique()), "rival": round(float(r["rival"][0]), 1), "column": round(float(r["column"][0]), 1), "more": round(float(d[0]), 1), "range": span(d), "p": round(float(2 * min((d[1:] <= 0).mean(), (d[1:] >= 0).mean())), 4)}
    if "fake" in r:
        f = r["fake"] - r["rival"]
        out |= {"fake": round(float(f[0]), 1), "fake range": span(f), "more than the fake": span(d - f)}
    return out


def one_idea(learn, test, idea):
    yl, yt = stronger(learn, idea), stronger(test, idea)
    a, b = learn[learn.seen & np.isfinite(yl)], test[test.seen & np.isfinite(yt)]
    ya, yb = yl[a.index], yt[b.index]
    fa, fb = fake(a.reset_index(drop=True), 5), fake(b.reset_index(drop=True), 6)
    s = {"rival": Line(a, ya, RIVAL)(b), "column": Line(a, ya, RIVAL + COLUMN)(b), "fake": Line(fa, ya, RIVAL + COLUMN)(fb), "now": Line(a, ya, RIVAL + ["col", "col_none"])(b), "change": Line(a, ya, RIVAL + ["col_change"])(b)}
    return b.reset_index(drop=True), yb, s


def verdict(r):
    """r: idea → result. Adds p after Holm, and yes, no or undecided."""
    order, worst = sorted(r, key=lambda k: r[k]["p"]), 0
    for i, k in enumerate(order):
        worst = max(worst, min(1, r[k]["p"] * (len(order) - i)))
        r[k]["p after Holm"] = round(worst, 4)
    for x in r.values():
        yes = x["p after Holm"] < 0.05 and x["more"] >= 5 and x["without the biggest day"] > 0 and x["more than the fake"][0] > 0
        x["answer"] = "yes" if yes else "no" if x["range"][1] < 5 else "undecided"
    return r


def main_numbers(learn, test, more=True):
    out = {}
    for k in IDEAS:
        b, y, s = one_idea(learn, test, k)
        three = {n: s[n] for n in ("rival", "column", "fake")}
        out[k] = judged(b, y, three)
        keep = (b.day != b.day.value_counts().index[0]).to_numpy()
        out[k]["without the biggest day"] = judged(b[keep].reset_index(drop=True), y[keep], {n: v[keep] for n, v in three.items()})["more"]
        if not more:
            continue
        two = lambda m, n="column", rate=FALSE: judged(b[m].reset_index(drop=True), y[m], {"rival": s["rival"][m], "column": s[n][m]}, rate) if y[m].sum() >= 20 else {"rows": int(m.sum()), "stronger": int(y[m].sum()), "too few": True}
        every = np.ones(len(b), bool)
        g = b.month.to_numpy()
        parts = {"December to February": np.isin(g, (12, 1, 2)), "March to May": np.isin(g, (3, 4, 5)), "June to August": np.isin(g, (6, 7, 8)), "September to November": np.isin(g, (9, 10, 11)), "under 60 km": (b.km < 60).to_numpy(), "60 to 120 km": b.km.between(60, 120).to_numpy(), "over 120 km": (b.km > 120).to_numpy(), "since August 5, 2025": (b.day >= NEW_FILES).to_numpy(), "before": (b.day < NEW_FILES).to_numpy(), "no hail index yet": (b.mesh <= 0).to_numpy(), "not growing before": ((b.vild15 <= 0) & (b.mesh15 <= 0)).to_numpy()}
        out[k]["parts"] = {n: two(m) for n, m in parts.items()}
        out[k]["column now alone"], out[k]["its change alone"] = two(every, "now"), two(every, "change")
        out[k]["at 5 false alarms"], out[k]["at 20"] = two(every, rate=0.05), two(every, rate=0.20)
    return verdict(out)


def shares(q):
    """In plain numbers: at the same strength now, how many of 100 got stronger with no, a middling and a large column."""
    out = {}
    for k in IDEAS:
        y = stronger(q, k)
        g = q[q.seen & np.isfinite(y)]
        yy = y[g.index]
        c, r = g.area.to_numpy(), {}
        cut = np.quantile(c[c > 0], 2 / 3) if (c > 0).any() else 1
        size = np.where(c <= 0, 0, np.where(c <= cut, 1, 2))
        strong = pd.qcut(g[IDEAS[k][0]].rank(method="first"), 5, labels=False).to_numpy()
        for i, n in enumerate(("none", "middling", "large")):
            # Every fifth of strength counts the same in all three.
            each = [yy[(size == i) & (strong == s)].mean() if ((size == i) & (strong == s)).any() else np.nan for s in range(5)]
            r[n] = {"storms": int((size == i).sum()), "stronger of 100": round(100 * float(yy[size == i].mean()), 1), "at the same strength": round(100 * float(np.nanmean(each)), 1)}
        hidden = q[~q.seen & np.isfinite(y)]
        r["can't be seen"] = {"storms": len(hidden), "stronger of 100": round(100 * float(y[hidden.index].mean()), 1) if len(hidden) else None}
        out[k] = r | {"large from, km²": round(float(cut), 1)}
    return out


if __name__ == "__main__":
    what, folder, *out = sys.argv[1:]
    first, second = (open(f"{HERE}/days-{k}.txt").read().split() for k in ("first", "second"))
    a = load(folder, first)
    print("first half:", a.day.nunique(), "days with storms,", len(a), "rows")
    if what == "open":
        names = sorted(set(a.block))
        half = a.block.isin(names[::2])
        r = {"shares": shares(a), "first half, one part on the other": main_numbers(a[~half].reset_index(drop=True), a[half].reset_index(drop=True), more=False)}
        print(json.dumps(r, indent=1))
    else:
        b = load(folder, second)
        print("second half:", b.day.nunique(), "days with storms,", len(b), "rows")
        r = {"answers": main_numbers(a, b), "shares": shares(b)}
        json.dump(r, open(out[0], "w"), indent=1)
        print(json.dumps({k: {n: v for n, v in x.items() if n != "parts"} for k, x in r["answers"].items()}, indent=1))
