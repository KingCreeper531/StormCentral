"""
Where is the tornado, seen from its storm's place on the radars' list?  python place.py <work> <days.txt>    (after prepare.py)

At each scan during a tornado of 4 minutes or more: the nearest listed storm within 15 km, the distance along its motion
(minus: behind) and to the right of it, by the storm's speed. A mistake in time would grow with the speed, a place doesn't.
"""
import sys

import numpy as np

import prepare as P
import truth


def main(work, listed):
    days = open(listed).read().split()
    tor, rows = P.tornadoes(work), []
    for d in days:
        a = P.run.linked(work, d)[["t", "lat", "lon", "u", "v"]].to_numpy(float)
        for q in tor:
            if q["day"] != d or q["t1"] - q["t0"] < 240:
                continue
            k = a[(a[:, 0] >= q["t0"]) & (a[:, 0] <= q["t1"])]
            for t in np.unique(k[:, 0]):
                y, (la, lo) = k[k[:, 0] == t], truth.places(q, np.array([t]))
                n, e = (la[0] - y[:, 1]) * 111.195, (lo[0] - y[:, 2]) * 111.195 * np.cos(np.radians(y[:, 1]))
                r, speed = np.hypot(n, e), np.hypot(y[:, 3], y[:, 4])
                i = int(np.argmin(np.nan_to_num(r, nan=1e9)))
                if r[i] <= 15 and speed[i] > 0.004:
                    rows.append((1000 * speed[i], (e[i] * y[i, 3] + n[i] * y[i, 4]) / speed[i], (e[i] * y[i, 4] - n[i] * y[i, 3]) / speed[i]))
    z = np.array(rows)
    print(len(z), "scans; km along the motion and to the right, middle values:", np.median(z[:, 1:], 0).round(1))
    for lo, hi in ((4, 10), (10, 15), (15, 20), (20, 40)):
        k = (z[:, 0] >= lo) & (z[:, 0] < hi)
        print(f"{lo} to {hi} m/s: {k.sum()} scans", np.median(z[k, 1:], 0).round(1))


if __name__ == "__main__":
    main(*sys.argv[1:3])
