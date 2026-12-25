"""Made-up towns with known answers: python test_path.py"""
import json
import os
import tempfile

import numpy as np

import count_path as C
from count import Drawn

with tempfile.TemporaryDirectory() as w:
    t = 1626847440
    t -= t % 120
    json.dump([{"day": "2021-07-20", "set": "A", "event": "Severe Thunderstorm Warning", "t": t, "at": t - 600, "ends": t + 2400}], open(f"{w}/motion.json", "w"))
    row = lambda named, along=10, cross=0, inside=True: {"w": 0, "i": 0, "lat": 0, "lon": 0, "inside": inside, "named": named, "line": named, "cone": [named, 1], "along": along, "cross": cross}
    json.dump({"cones": [[1.5, 0.2], [5, 0.3]], "warnings": [{"minutes": 40, "kt": 30}], "rows": [row(20), row(20), row(20), row(None, -5), row(None, 10, 9), row(None, 60), row(10, inside=False)]}, open(f"{w}/path.json", "w"))
    s = np.full((46, 7), -99, np.int8)
    s[5:, 0] = 50  # at 10, told 20: 10 too late
    s[0:, 1] = 50  # there already
    # 2: never;  3: behind, there at 4;  4: beside, at 8;  5: later, at 50, after the end
    s[2:, 3], s[4:, 4], s[25:, 5], s[6:, 6] = 47, 50, 50, 50
    np.savez(f"{w}/hit.npz", s5=s)
    q, cones = C.load(w, "A")
    D = Drawn(q.day.unique())
    assert q.at45.fillna(-1).tolist() == [10, 0, -1, 4, 8, 50, 12] and q.age.tolist() == [10] * 7
    x = C.late_table(q[q.named.notna()], D, 45, "named", [("all", q[q.named.notna()])]).split("\n")[-1]
    assert "| 4 | 1 | 25 [" in x and "| 33 [" in x and "| 67 [" in x, x
    y = C.left_out(q, D, cones, 45)
    assert "reached before its end: 4" in y and "of those reached: 50 [" in y and "behind the storm's point 1" in y and "beside the cone 1" in y, y
print("all fine")
