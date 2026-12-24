"""
Could the gate have seen anything? Checks beside it that decide nothing:  python checks.py <columns> <places.parquet> <days> <check>

raw: without the chance accounted for;  power: the smallest odds ratio it finds 4 times in 5 (after Holm's first step);
far, near: places over 100 km from a radar, and the others;  ground: also tornadoes already on the ground;  east19, east16: by satellite
"""
import sys

import numpy as np

import gate

if __name__ == "__main__":
    folder, places, listed, check = sys.argv[1:5]
    q = gate.load(folder, places, open(listed).read().split()[:60])
    if check != "ground":
        q = q[~q.right | q.minutes_to_it.between(0, 30)]
    keep = {"far": q.radar_km > 100, "near": q.radar_km <= 100, "east19": q.day >= "2025-04-07", "east16": q.day < "2025-04-07"}
    q = (q[keep[check]] if check in keep else q).reset_index(drop=True)
    V = gate.eight(q)
    if check == "raw":
        q["p"] = 0.5  # the same chance everywhere: nothing is accounted for
        gate.curve = lambda p: np.ones((len(p), 1))
    for c in V:
        b, d, n, m = gate.odds(V[c].to_numpy(float), q, 300)
        lo, hi = np.exp(np.percentile(d, [2.5, 97.5]))
        more = f"; found 4 times in 5 from {np.exp((2.73 + 0.84) * d.std()):.2f}" if check == "power" else ""
        print(f"{check:7s}{c:20s} {np.exp(b):.2f} [{lo:.2f} to {hi:.2f}] {n} right of {m}{more}", flush=True)
