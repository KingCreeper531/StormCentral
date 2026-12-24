"""
Which tornadoes the marks find, and how far off they are:  python groups.py <work> <scores.parquet> [marks a day…]

Found: by strength, by distance to the nearest radar, by distance to the nearest storm outline's middle (2020 to 2022 only), and
by how weak the rotation was near a radar. Off: from the marked spot, as shown and moved on to the minute the tornado begins,
to where it begins. Every day read counts once here, without weights.
"""
import json
import os
import sys

import numpy as np
import pandas as pd

import rounds as C
from truth import km, moved

RADARS = np.array(list(json.load(open(os.path.join(C.HERE, "../tornado-look/radars.json"))).values()), float)[:, :2]


def rotation(work, tor):
    """The strongest smoothed low rotation (0.001/s) seen within 15 km of each tornado's beginning in the 30 minutes before it."""
    out = {}
    for d in {x["day"] for x in tor}:
        p = pd.read_parquet(f"{work}/tables/{d}.parquet", columns=["_t", "_lat", "_lon", "lls_max3"])
        for x in tor:
            if x["day"] == d:
                k = p[(p._t <= x["t0"]) & (p._t >= x["t0"] - 1800)]
                k = k.lls_max3[km(k._lat.to_numpy(), k._lon.to_numpy(), x["lat"], x["lon"]) <= 15]
                out[x["id"]] = float(k.max()) if len(k) else 0.0
    return out


def main(work, file, goals):
    q = pd.read_parquet(file)
    w = pd.read_json(file.replace(".parquet", ".days.json"), typ="series", convert_axes=False).sort_index()
    tor = [x for x in C.places.O.tornadoes(work) if x["day"] in set(w.index)]
    c = pd.read_csv(f"{work}/nearest-middle.csv", dtype={"event_id": str})
    middle = dict(zip(c.event_id, c.km_to_nearest_middle))
    q = C.cut(q, len(w))
    by, none = dict(tuple(q.groupby("day"))), q[:0]
    # The threshold that makes so many marks a day, on days weighted as they are among the free days.
    grid = np.quantile(q.score, np.linspace(0.2, 0.998, 60))
    n = np.stack([C.counted((d, by.get(d, none), grid, []))[0] for d in w.index], 1) @ w.to_numpy(float) / w.sum()
    radar = {x["id"]: km(RADARS[:, 0], RADARS[:, 1], x["lat"], x["lon"]).min() for x in tor}
    spin = rotation(work, tor)
    near = [spin[x["id"]] for x in tor if radar[x["id"]] < 60]
    print("strongest low rotation in the 30 min before, tornadoes under 60 km from a radar, at 10 / 25 / 50 / 75 / 90%:", np.percentile(near, [10, 25, 50, 75, 90]).round(1))
    for g in goals:
        h = grid[int(np.argmin(abs(n - g)))]
        first, off = {}, []
        for d in w.index:
            x = C.J.table(by.get(d, none))
            t = [a for a in tor if abs(a["t0"] - C.places.O.begins(d) - 43200) < 54000]
            p = C.J.path(t)
            for i in C.J.marks(x, h):
                for j in C.J.right(x, i, p):
                    a = t[j]
                    s = a["t0"] - x[0][i]
                    if a["id"] not in first or first[a["id"]] < s / 60:
                        first[a["id"]] = s / 60
                    if s > 0:
                        y = moved(x[1][i], x[2][i], x[3][i] * s / 1000, x[4][i] * s / 1000)
                        off.append((s / 60, km(x[1][i], x[2][i], a["lat"], a["lon"]), km(*y, a["lat"], a["lon"])))
        found = lambda m: f"{100 * np.mean([x['id'] in first for x in tor if m(x)]):5.1f} of {sum(m(x) for x in tor):4d}" if any(m(x) for x in tor) else "    – "
        print(f"\nabout {g} marks a day (level {h:.3f}); found of 100:")
        for name, m in {
            "all": lambda x: True, "EF0 or unknown": lambda x: x["ef"] < 1, "EF1": lambda x: x["ef"] == 1, "EF2 and stronger": lambda x: x["ef"] >= 2,
            "radar under 60 km": lambda x: radar[x["id"]] < 60, "60 to 120 km": lambda x: 60 <= radar[x["id"]] < 120, "over 120 km": lambda x: radar[x["id"]] >= 120,
            "under 60 km, rotation under 6": lambda x: radar[x["id"]] < 60 and spin[x["id"]] < 6,
            "under 60 km, 6 to 10": lambda x: radar[x["id"]] < 60 and 6 <= spin[x["id"]] < 10, "under 60 km, 10 and more": lambda x: radar[x["id"]] < 60 and spin[x["id"]] >= 10,
            "outline's middle up to 10 km": lambda x: middle.get(x["id"], -1) >= 0 and middle[x["id"]] <= 10, "10 to 25 km": lambda x: 10 < middle.get(x["id"], -1) <= 25, "farther": lambda x: middle.get(x["id"], -1) > 25,
        }.items():  # fmt: skip
            print(f"  {name:30s} {found(m)}")
        if off:
            o = np.array(off)
            for a, b in ((0, 10), (10, 20), (20, 30)):
                k = (o[:, 0] > a) & (o[:, 0] <= b)
                if k.sum() >= 5:
                    e = lambda c: " / ".join(f"{v:.1f}" for v in np.percentile(o[k, c], [50, 90]))
                    print(f"  begins {a}-{b} min after the mark: {k.sum():4d}; km off (middle / 90%): spot as shown {e(1)}, moved on {e(2)}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], [float(x) for x in sys.argv[3:]] or [4, 13])
