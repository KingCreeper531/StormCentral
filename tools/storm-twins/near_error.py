"""
Gate 2's error (FIRST-STEP.md): how well the rotation at zero is measured. All storms of their own that near.py found; no outcome is read.

  python near_error.py <folder of near.py> <sets of near_sets.py, only for who was seen by two radars>

High end as in scan_error.py: the scatter of all scans around the storm's own line over 35 minutes, neighbouring scans' likeness counted in.
"""
import glob
import json
import sys

import numpy as np
import pandas as pd

import scan_error as E

R = []
for f in glob.glob(f"{sys.argv[1]}/*.json"):
    for q in json.load(open(f))["rotations"]:
        if q["steady"] and not q["line"]:
            a = np.array(sorted([w[0] / 60, w[1], w[2]] for w in q["back"] if w[1] is not None), float).reshape(-1, 3)
            if len(a):
                R.append(a)
x = np.array([o for o in (E.one(a, 1) for a in R) if o])
sd, sdt = x[:, 0].std(), x[:, 1].std()
rho = np.clip(np.median(x[:, 4]) + 2 / np.median(x[:, 5]), 0, 0.9)
grow = 1 + 2 * sum((1 - i / 4) * rho**i for i in (1, 2, 3))
low, high = np.sqrt((x[:, 2] ** 2).mean()) / 2, np.sqrt(x[:, 3].mean() / 4 * grow)
trend = np.sqrt((x[:, 3] * x[:, 6]).mean() * (1 + rho) / (1 - rho))
print(f"{len(R)} rotations, {len(x)} with 6 scans or more; SD between storms {sd:.2f} m/s; error of the mean of 4 scans {low:.2f} to {high:.2f} = {low / sd:.2f} to {high / sd:.2f} SD; trend SD {sdt:.2f}, error at most {trend:.2f} = {trend / sdt:.2f} SD; neighbouring scans alike {rho:.2f}")
s = pd.read_parquet(sys.argv[2]).drop_duplicates("name")
s = s[s.rot2.notna()]
if len(s) > 5:
    d = s.rot - s.rot2
    print(f"two radars on the same storm ({len(s)}): apart by {np.sqrt((d**2).mean() / 2):.2f} m/s each, {np.sqrt((d**2).mean() / 2) / sd:.2f} SD; mean difference {d.mean():+.2f}")
