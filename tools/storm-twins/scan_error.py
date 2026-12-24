"""
How well the rotation at zero is measured, from scan to scan (PLAN.md). No outcome is read and no sign is computed.

  python scan_error.py <storms.parquet> <folder of count.py measure>

Low end: the last four scans split in two halves (1st and 3rd against 2nd and 4th): only what jumps from scan to scan.
High end: the scatter of all scans around the storm's own straight line over 30 minutes, with the likeness of neighbouring
scans taken into account: also holds real ups and downs. An error that all scans of a storm share shows in neither.
"""
import json
import os
import sys

import numpy as np
import pandas as pd

import count as K


def one(a, k):
    a = a[np.isfinite(a[:, k])]
    if len(a) < 6 or a[0, 0] > -20:
        return None
    t, v = a[:, 0], a[:, k]
    A = np.c_[np.ones(len(t)), t]
    b, *_ = np.linalg.lstsq(A, v, rcond=None)
    e = v - A @ b
    return v[-4:].mean(), b[1] * 30, ((v[-4] + v[-2]) - (v[-3] + v[-1])) / 2, (e**2).sum() / (len(t) - 2), (e[1:] * e[:-1]).mean() / max((e**2).mean(), 1e-9), len(t), np.linalg.inv(A.T @ A)[1, 1] * 900


if __name__ == "__main__":
    m, folder = pd.read_parquet(sys.argv[1]).drop_duplicates("name"), sys.argv[2]
    R = []
    for j in m.to_dict("records"):
        f = f"{folder}/{j['name']}-{j['radar']}.json"
        if os.path.exists(f):
            a = json.load(open(f))
            if isinstance(a, list) and len(a) >= 6:
                R.append(np.array(sorted(a), float))
    for name, k, unit in (("rotation speed, m/s", 1, 1), ("azimuthal shear, 1/1000 s", 2, 1000)):
        x = np.array([o for o in (one(r, k) for r in R) if o])
        sd, sdt = x[:, 0].std() * unit, x[:, 1].std() * unit
        rho = np.clip(np.median(x[:, 4]) + 2 / np.median(x[:, 5]), 0, 0.9)  # lifted a little: short lines pull it down
        grow = 1 + 2 * sum((1 - i / 4) * rho**i for i in (1, 2, 3))
        low = np.sqrt((x[:, 2] ** 2).mean()) / 2 * unit
        high = np.sqrt(x[:, 3].mean() / 4 * grow) * unit
        trend = np.sqrt((x[:, 3] * x[:, 6]).mean() * (1 + rho) / (1 - rho)) * unit
        print(f"{name}: {len(x)} storms; SD between storms {sd:.2f}, error of the mean of 4 scans {low:.2f} to {high:.2f} = {low / sd:.2f} to {high / sd:.2f} SD; trend SD {sdt:.2f}, error at most {trend:.2f} = {trend / sdt:.2f} SD; neighbouring scans alike {rho:.2f}")
