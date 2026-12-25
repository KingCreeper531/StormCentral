"""
The second step (SECOND.md): path 1's line with the picture's score beside its seven inputs.

  python second.py check                                  path 1's own fold models on these inputs give `second` again (no truth)
  python second.py <out> <scores.parquet> [more scores]   the 140 choosing days, learned in folds on them alone
  OPEN_COUNT=1 python second.py <out> <…140> <…280>       the 280 others, learned in folds on all 420

Writes days.txt and old, new, same (the same step without the score) as gain.py reads them.
"""
import json
import os
import sys

import numpy as np
import pandas as pd

import base as B

SEVEN = ["first", "probtor10", "net", "n_wide", "n_chip", "net_max30", "net_mean30"]


class Line:
    """tornado-look/v2/train.py's Line, word for word but for the rows it leaves out above 700,000."""

    def __init__(self, x, y, c=1.0):
        from sklearn.linear_model import LogisticRegression

        x = self.squeeze(x)
        self.mid = np.nan_to_num(np.nanmedian(x, 0))
        x = np.where(np.isnan(x), self.mid, x)
        self.m, self.s = x.mean(0), np.maximum(x.std(0), 1e-6)
        self.lr = LogisticRegression(C=c, max_iter=150).fit(np.clip((x - self.m) / self.s, -5, 5), y)

    @staticmethod
    def squeeze(x):
        return np.sign(x) * np.log1p(np.abs(x))

    def predict(self, x):
        x = self.squeeze(x)
        x = np.where(np.isnan(x), self.mid, x)
        return self.lr.predict_proba(np.clip((x - self.m) / self.s, -5, 5))[:, 1]


def rows(days, truth=True):
    use = [("day", "in", days)]
    key = ["day", "storm", "known"]
    d = pd.read_parquet(f"{B.DATA}/newer-days.parquet", columns=[*key, "lat", "lon", "east", "north", "first", "probtor10", "net", "net_max30", "net_mean30", "second", *(["right"] if truth else [])], filters=use)
    e = pd.read_parquet(f"{B.DATA}/newer-days-extra.parquet", columns=[*key, "n_wide", "n_chip"], filters=use)
    assert all((d[c].to_numpy() == e[c].to_numpy()).all() for c in key)  # same rows in the same order
    d = d.assign(n_wide=e.n_wide, n_chip=e.n_chip)
    d["day"], d["t"], d["id"] = d.day.astype(str), d.known.astype("int64") / 1000.0, d.storm.astype(str)
    for c in ("lat", "lon", "east", "north", "second"):
        d[c] = d[c].astype(float)
    return d


def inputs(d):
    x = d[SEVEN].to_numpy(float)
    p = np.clip(x[:, 0], 1e-5, 1 - 1e-5)
    x[:, 0], x[:, 1] = np.log(p / (1 - p)), np.nan_to_num(x[:, 1])
    return x.astype(np.float32)


def check():
    d = rows(sorted(open(f"{B.DATA}/newer-days.txt").read().split()), truth=False)
    x, f, s = inputs(d), d.day.map(B.fold).to_numpy(), np.zeros(len(d))
    for k in range(5):
        m = json.load(open(f"{B.DATA}/models/second-fold{k}.json"))
        z = Line.squeeze(x[f == k])
        z = np.where(np.isnan(z), m["mid"], z)
        s[f == k] = 1 / (1 + np.exp(-(np.clip((z - m["mean"]) / m["sd"], -5, 5) @ m["weights"] + m["constant"])))
    print("largest difference to `second`", np.abs(s - d.second).max())


def main(out, *files):
    chosen = sorted(open(f"{B.DATA}/chosen-140.txt").read().split())
    if os.environ.get("OPEN_COUNT") == "1":
        every = sorted(open(f"{B.DATA}/newer-days.txt").read().split())
        ds = sorted(set(every) - set(chosen))
    else:
        every = ds = chosen
    d = rows(every)
    a = pd.concat([pd.read_parquet(f, columns=["day", "storm", "t", "A"]) for f in files])
    assert set(a.day) <= set(every)
    # Two list files that came at the same moment give two rows of one storm (81 of 414,218): both take the first one's score.
    a, n = a.drop_duplicates(["day", "storm", "t"]), len(d)
    d = d.merge(a, on=["day", "storm", "t"], how="left", validate="many_to_one")
    have = d.A.notna().to_numpy()
    assert len(d) == n and len(d[have].drop_duplicates(["day", "storm", "t"])) == len(a) and ((d["first"] >= 0.02) & (d.second >= 0.05))[have].all()
    could = ((d["first"] >= 0.02) & (d.second >= 0.05)).to_numpy()
    print(f"{len(every)} days, {n} rows, {could.sum()} should have a score, {have.sum()} do; {int(d.right[have].sum())} of them right")
    # The score is a log odds already, like the network's values, and goes through the same squeezing.
    x = np.c_[inputs(d), d.A.to_numpy(np.float32)]
    y, day = d.right.to_numpy(int), d.day.to_numpy()
    f = d.day.map(B.fold).to_numpy()
    new = {"new": d.second.to_numpy().copy(), "same": d.second.to_numpy().copy()}
    for k in range(5):
        far = {q: B.apart(q, k) for q in every}
        learn, judge = have & np.array([far[q] for q in day]), have & (f == k)
        for name, c in (("new", 8), ("same", 7)):
            m = Line(x[learn, :c], y[learn])
            if judge.any():
                new[name][judge] = m.predict(x[judge, :c])
            print(k, name, learn.sum(), "rows; weights", m.lr.coef_[0].round(2))
    # Said against happened, on days the step has not learned from; only where there is a score. Before any mark is counted.
    here = have & d.day.isin(set(chosen)).to_numpy()
    for name, v in (("old", d.second.to_numpy()), *new.items()):
        cut = np.quantile(v[here], [0.5, 0.8, 0.95])
        g = np.digitize(v[here], cut)
        print(f"{name}: chosen days, said {v[here].sum():.0f} right rows, happened {y[here].sum()};", "; ".join(f"{100 * v[here][g == i].mean():.0f} said {100 * y[here][g == i].mean():.0f} came" for i in range(4)))
    os.makedirs(out, exist_ok=True)
    open(f"{out}/days.txt", "w").write("\n".join(ds) + "\n")
    # The marks stand where the storm's tornado usually is, as for every version since the judge's version 4.
    d = B.J.at_tornado(d)
    mine = d.day.isin(set(ds)).to_numpy()
    for name, s in (("old", d.second.to_numpy()), *new.items()):
        q = d.assign(score=s)[mine & (s >= 0.02)]
        q[["day", "t", "lat", "lon", "east", "north", "score", "id"]].to_parquet(f"{out}/{name}.parquet")


if __name__ == "__main__":
    check() if sys.argv[1] == "check" else main(*sys.argv[1:])
