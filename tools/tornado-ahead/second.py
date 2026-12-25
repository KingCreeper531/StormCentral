"""
The second step (SECOND.md): a line of two numbers, the log odds of idea 6's chance (`second6`) and the pictures' score.

  python second.py <out> <scores.parquet>                 the 140 choosing days, learned in folds on them alone
  OPEN_COUNT=1 python second.py <out> <…140> <…280> …     the 280 others, learned in folds on all 420

Writes days.txt, old and new as gain.py reads them. Truth is made only for the days that are learned from.
"""
import os
import sys
import warnings

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

import base as B

warnings.filterwarnings("ignore", category=FutureWarning)
lab = lambda x: np.log(x / (1 - x))


def main(out, *files):
    chosen = sorted(open(f"{B.DATA}/chosen-140.txt").read().split())
    assert len(chosen) == 140
    every = ds = chosen
    if os.environ.get("OPEN_COUNT") == "1":
        every = sorted(open(f"{B.DATA}/newer-days.txt").read().split())
        ds = sorted(set(every) - set(chosen))
    d = pd.read_parquet(f"{B.DATA}/newer-days-both.parquet", columns=["day", "storm", "known", "lat", "lon", "east", "north", "first", "second6", "right_there"], filters=[("day", "in", every)])
    d["day"], d["t"], d["id"], d["s"] = d.day.astype(str), d.known.astype("int64") / 1000.0, d.storm.astype(str), d.second6.astype(float)
    for c in ("lat", "lon", "east", "north"):
        d[c] = d[c].astype(float)
    d = d[d.second6 > 0].reset_index(drop=True)  # 0: idea 6 doesn't score this storm
    a = pd.concat([pd.read_parquet(f, columns=["day", "storm", "t", "first", "lat", "lon", "A"]) for f in files]).rename(columns={"first": "first_a", "lat": "lat_a", "lon": "lon_a"})
    assert set(a.day) <= set(every)
    # What `second6` was learned towards: a mark right at the place where the storm's tornado usually is, which is where marks stand.
    # (The table's `right` is judged at the list's own place and says less often yes.)
    y = B.labelled(B.J.at_tornado(d))
    y = y.assign(right=(y.y != 0).astype(int)).drop_duplicates(["day", "storm", "t"])[["day", "storm", "t", "right"]]
    # Two list files that came at the same moment give two rows of one storm (81 of 414,218): both take the first one's score.
    a, n = a.drop_duplicates(["day", "storm", "t"]), len(d)
    d = d.merge(a, on=["day", "storm", "t"], how="left", validate="many_to_one")
    d = d.merge(y, on=["day", "storm", "t"], how="left", validate="many_to_one")
    d["right"] = d.right.fillna(-1).astype(int)  # rows outside their day's 24 hours have no verdict and aren't learned from
    have, could = d.A.notna().to_numpy(), ((d["first"] >= 0.02) & (d.second6 >= 0.05)).to_numpy()
    assert len(d) == n and len(d[have].drop_duplicates(["day", "storm", "t"])) == len(a)
    # Every scored row is found again with its first chance (the tables round it differently) and place (the scores' is moved already).
    q = B.J.at_tornado(d[have]).drop_duplicates(["day", "storm", "t"])
    print("found again: largest difference in first chance %.5f, in place %.5f degrees; scored but just under the cut now: %d" % (np.abs(q["first"] - q.first_a).max(), max(np.abs(q.lat - q.lat_a).max(), np.abs(q.lon - q.lon_a).max()), (have & ~could).sum()))
    assert np.abs(q["first"] - q.first_a).max() < 1e-4 and max(np.abs(q.lat - q.lat_a).max(), np.abs(q.lon - q.lon_a).max()) < 1e-4
    known = (d.right >= 0).to_numpy()
    print(f"truth here and in path 1's table: the same for {(d.right[known] == d.right_there[known]).sum()} of {known.sum()} rows")
    print(f"{len(every)} days, {n} rows, {could.sum()} should have a score, {(could & ~have).sum()} of them have none")
    x = np.c_[lab(np.clip(d.s, 1e-5, 1 - 1e-5)), d.A.fillna(0)]
    y, f, new = d.right.to_numpy(int), d.day.map(B.fold).to_numpy(), d.s.to_numpy().copy()
    for k in range(5):
        far = {q: B.apart(q, k) for q in every}
        learn, judge = have & (y >= 0) & d.day.map(far).to_numpy(bool), have & (f == k)
        m = LogisticRegression(C=1.0, max_iter=1000).fit(x[learn], y[learn])
        print(f"fold {k}: {learn.sum()} rows, weights {m.coef_[0].round(2)}, constant {m.intercept_[0]:.2f}")
        if judge.any():
            new[judge] = m.predict_proba(x[judge])[:, 1]
    # Said against happened, on days the step has not learned from; only the choosing days, only where there is a score.
    here = have & (y >= 0) & d.day.isin(set(chosen)).to_numpy()
    for name, v in (("old", d.s.to_numpy()), ("new", new)):
        g = np.digitize(v[here], np.quantile(v[here], [0.5, 0.8, 0.95]))
        print(f"{name}: chosen days, said {v[here].sum():.0f} right rows, happened {y[here].sum()};", "; ".join(f"{100 * v[here][g == i].mean():.0f} said {100 * y[here][g == i].mean():.0f} came" for i in range(4)))
    os.makedirs(out, exist_ok=True)
    open(f"{out}/days.txt", "w").write("\n".join(ds) + "\n")
    d = B.J.at_tornado(d)  # where the storm's tornado usually is, as for every version since the judge's version 4
    mine = d.day.isin(set(ds)).to_numpy()
    for name, s in (("old", d.s.to_numpy()), ("new", new)):
        q = d.assign(score=s)[mine & (s >= 0.02)]
        q[["day", "t", "lat", "lon", "east", "north", "score", "id"]].to_parquet(f"{out}/{name}.parquet")


if __name__ == "__main__":
    main(*sys.argv[1:])
