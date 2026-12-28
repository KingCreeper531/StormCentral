"""The gate's rows (GATE.md), drawn by net-line's chance and the seed only, before any picture. Used by pick.py gate."""
import os

import numpy as np
import pandas as pd

import base as B

NEAR, PARTNERS = 0.1, 6
lab = lambda x: np.log(x / (1 - x))


def rows(all_=False):
    days = open(f"{B.HERE}/gate-days.txt").read().split()
    assert set(days) <= set(open(f"{B.DATA}/chosen-140.txt").read().split())
    d = B.labelled(B.table("newer-days.parquet", days, ["second", "net", "vrot_place", "net_age"]))
    d = d[d["first"] >= 0.02].copy()
    d["base"], d["slot"] = lab(d.second.astype(float)), (d.t // 600).astype(int)
    d["had"] = d.groupby(["day", "storm"]).y.transform(lambda y: (y != 0).any())
    d["kind"] = d.y
    # One row per storm and ten minutes; the kinds apart, so that a left-out row doesn't take the place of a yes.
    d = d.drop_duplicates(["day", "storm", "slot", "kind"]).reset_index(drop=True)
    if all_:
        return d
    r = np.random.default_rng(0)
    yes, no = d[d.y == 1], d[d.y == 0]
    # Each yes draws new partners at random among all rows of nearly the same chance, whatever storm they come from. So within a
    # chance the no rows are as in life: most from storms that never had a tornado.
    base, have = no.base.to_numpy(), np.zeros(len(no), bool)
    for b in r.permutation(yes.base.to_numpy()):
        near = np.flatnonzero((np.abs(base - b) <= NEAR) & ~have)
        have[r.choice(near, min(PARTNERS, len(near)), replace=False)] = True
    left = d[d.y == -1]
    out = pd.concat([yes, no[have], left.iloc[np.sort(r.choice(len(left), min(600, len(left)), replace=False))]], ignore_index=True)
    return out.sort_values(["day", "storm", "t"], ignore_index=True)


if __name__ == "__main__":
    a = rows(True)
    print("all rows", a.y.value_counts().to_dict(), "days with a yes", a[a.y == 1].day.nunique(), "storms", a[a.y == 1].groupby(["day", "storm"]).ngroups, "tornadoes", a[a.y == 1].who.nunique())
    q = rows()
    print("to be read", q.y.value_counts().to_dict())
