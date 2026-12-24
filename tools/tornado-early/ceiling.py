"""
Is there a place with rotation at all, 10 to 30 minutes before a tornado begins, that leads to within 10 km of its beginning?

  python ceiling.py <tables> <work>

The place moves on with its own motion to the minute the tornado begins. It counts from when it could be seen.
"""
import glob
import json
import os
import sys

import numpy as np
import pyarrow.parquet as pq

import places
from truth import km, moved

RADARS = np.array(list(json.load(open(os.path.join(places.HERE, "../tornado-look/radars.json"))).values()), float)[:, :2]
FLOORS = (2.4, 3, 4, 5, 6, 8)


def main(folder, work):
    ds = sorted(os.path.basename(f)[:10] for f in glob.glob(f"{folder}/*.parquet"))
    import pandas as pd

    # From tornado-ai-2 (tools/tornado-ai/nearest-middle.csv): how far the nearest storm outline's middle was. 2020 to 2022.
    f, middle = f"{work}/nearest-middle.csv", {}
    if os.path.exists(f):
        c = pd.read_csv(f, dtype={"event_id": str})
        middle = dict(zip(c.event_id, c.km_to_nearest_middle))
    rng = np.random.default_rng(1)
    rows, load, tor = [], [], places.O.tornadoes(work)
    for d in ds:
        t = pq.read_table(f"{folder}/{d}.parquet", columns=["_seen", "_lat", "_lon", "_east", "_north", "lls_max3"])
        s, la, lo, e, n, v = (t.column(c).to_numpy().astype(float) for c in t.column_names)
        load.append([(v >= f).sum() / 360 for f in FLOORS])
        for q in (q for q in tor if q["day"] == d):
            w = q["t0"] - s
            far = lambda k, a=0, b=0: km(*moved(la[k], lo[k], e[k] * w[k] / 1000, n[k] * w[k] / 1000), *moved(q["lat"], q["lon"], a, b))
            k = np.flatnonzero((w >= 600) & (w <= 1800))
            x = far(k)
            luck = []
            for h in rng.random(8) * 2 * np.pi:  # the same count at points 60 to 100 km away: what chance gives in the same weather
                z = rng.uniform(60, 100)
                c = far(k, z * np.sin(h), z * np.cos(h))
                luck.append([(v[k][c <= 10] >= f).any() for f in FLOORS])
            j = np.flatnonzero((w >= -300) & (w <= 1800))
            y = far(j)
            rows.append([q["ef"], km(RADARS[:, 0], RADARS[:, 1], q["lat"], q["lon"]).min(), min(x, default=999), v[k][x <= 10].max(initial=0), v[j][y <= 10].max(initial=0), middle.get(q["id"], np.nan), *np.mean(luck, 0)])
    r, load = np.array(rows), np.array(load)
    print(len(ds), "days,", len(r), "tornadoes. Of 100 with a place 10 to 30 minutes ahead / from 30 minutes ahead to 5 after its beginning, by the smoothed shear asked for (0.001/s):")
    groups = {"all": r[:, 0] > -9, "EF2+": r[:, 0] >= 2, "radar under 60 km": r[:, 1] < 60, "60 to 120 km": (r[:, 1] >= 60) & (r[:, 1] < 120), "over 120 km": r[:, 1] >= 120, "outline to 10": r[:, 5] <= 10, "10 to 25 km": (r[:, 5] > 10) & (r[:, 5] <= 25), "farther": r[:, 5] > 25}
    print(f"{'':20s}" + "".join(f"{f:>13}" for f in FLOORS))
    for g, m in groups.items():
        print(f"{g:14s} {m.sum():4d} " + "".join(f"{100 * (r[m, 3] >= f).mean():6.0f} /{100 * (r[m, 4] >= f).mean():4.0f} " for f in FLOORS) if m.any() else g)
    print(f"{'by luck, 60-100 km off':20s}"[:20] + "".join(f"{100 * x:6.0f}       " for x in r[:, 6:].mean(0)))
    print(f"{'places at a time':20s}" + "".join(f"{x:13.1f}" for x in load.mean(0)))
    print("nearest place 10 to 30 minutes ahead, km off:", np.percentile(r[:, 2], [10, 25, 50, 75, 90]).round(1))


if __name__ == "__main__":
    main(*sys.argv[1:3])
