"""The judge on invented marks and tornadoes: python test_judge.py"""
import math

import numpy as np

import judge

H = 3600.0


def q(rows):
    """rows: (t, lat, lon, east, north, score, id)"""
    rows = sorted(rows, key=lambda r: (r[0], -r[5], r[6]))
    return (*(np.array([r[k] for r in rows], float) for k in range(6)), [r[6] for r in rows])


def tornado(t0, t1, lat, lon, lat1, lon1):
    return {"t0": t0, "t1": t1, "pieces": [[t0, t1, lat, lon, lat1, lon1, 1, "x"]], "id": "x", "ef": 1}


def km_north(lat, km):
    return lat + km / judge.KM


def same(name, a, b):
    print("right" if a == b else f"WRONG: {a} instead of {b}", "–", name)
    return a == b


ok = []
# One storm that says so every 5 minutes for an hour: a new mark only after 30 minutes.
one = q([(k * 300, 35, -97, 0, 0, 0.9, "a") for k in range(13)])
ok.append(same("a mark holds 30 minutes, then a new one", judge.marks(one, 0.5), [0, 7]))
ok.append(same("nothing below the threshold", judge.marks(one, 0.95), []))
# The storm moves 20 m/s north; without an id it is still the same mark, because the mark moves along.
moving = q([(k * 300, km_north(35, 6 * k), -97, 0, 20, 0.9, "") for k in range(6)])
ok.append(same("a mark moves with its storm", judge.marks(moving, 0.5), [0]))
standing = q([(k * 300, km_north(35, 6 * k), -97, 0, 0, 0.9, "") for k in range(3)])
ok.append(same("a mark that stands still is left behind", judge.marks(standing, 0.5), [0, 2]))
# Two marks 8 km apart are one, 12 km apart are two: many marks around one storm don't count as many right ones.
ok.append(same("8 km apart: one mark", len(judge.marks(q([(0, 35, -97, 0, 0, 0.9, "a"), (60, km_north(35, 8), -97, 0, 0, 0.9, "b")]), 0.5)), 1))
ok.append(same("12 km apart: two marks", len(judge.marks(q([(0, 35, -97, 0, 0, 0.9, "a"), (60, km_north(35, 12), -97, 0, 0, 0.9, "b")]), 0.5)), 2))
ok.append(same("the same id 12 km away: one mark", len(judge.marks(q([(0, 35, -97, 0, 0, 0.9, "a"), (60, km_north(35, 12), -97, 0, 0, 0.9, "a")]), 0.5)), 1))

mark = q([(H, 35, -97, 0, 0, 0.9, "a")])
for name, t, want in (("begins 29 minutes later", H + 29 * 60, [0]), ("begins 31 minutes later", H + 31 * 60, []), ("ended 4 minutes before", H - 6 * 60, [0]), ("ended 6 minutes before", H - 8 * 60, [])):
    ok.append(same(f"tornado {name}", judge.right(mark, 0, judge.path([tornado(t, t + 120, 35, -97, 35, -97)])), want))
ok.append(same("tornado 9 km away", judge.right(mark, 0, judge.path([tornado(H, H + 60, km_north(35, 9), -97, km_north(35, 9), -97)])), [0]))
ok.append(same("tornado 11 km away", judge.right(mark, 0, judge.path([tornado(H, H + 60, km_north(35, 11), -97, km_north(35, 11), -97)])), []))
east = -97 + 24 / (judge.KM * math.cos(math.radians(35)))
ok.append(same("the storm gets there in 20 minutes", judge.right(q([(H, 35, -97, 20, 0, 0.9, "a")]), 0, judge.path([tornado(H + 1200, H + 1260, 35, east, 35, east)])), [0]))

# A listed storm is only known once its scan could be read, and only as it was then.
g = {k: np.array(v, float) for k, v in {"t": [0, 300], "lat": [35, 36], "lon": [-97, -97], "u": [0, 0], "v": [0, 0]}.items()}
L = judge.prepare.LIST_S
ok.append(same("before the first scan could be read: unknown", judge.prepare.as_listed(g, L - 1), None))
ok.append(same("then as in the first scan", judge.prepare.as_listed(g, L + 299)["lat"], 35.0))
ok.append(same("then as in the second", judge.prepare.as_listed(g, L + 300)["lat"], 36.0))
ok.append(same("20 minutes after the last one: gone", judge.prepare.as_listed(g, L + 300 + 1201), None))

# What is said at listed storms stands 5 km behind and 3.7 km to the right.
row = judge.pd.DataFrame({"lat": [35.0], "lon": [-97.0], "east": [0.0], "north": [20.0]})
north = judge.at_tornado(row)
ok.append(same("moving north: 5 km south", round((35 - north.lat[0]) * judge.KM, 3), 5.0))
ok.append(same("moving north: 3.7 km east", round((north.lon[0] + 97) * judge.KM * math.cos(math.radians(35)), 3), 3.7))
east = judge.at_tornado(row.assign(east=20.0, north=0.0))
ok.append(same("moving east: 3.7 km south", round((35 - east.lat[0]) * judge.KM, 3), 3.7))
ok.append(same("moving east: 5 km west", round((-97 - east.lon[0]) * judge.KM * math.cos(math.radians(35)), 3), 5.0))
ok.append(same("standing still: stays", judge.at_tornado(row.assign(north=0.0)).lat[0], 35.0))

# At the same number of marks: between two thresholds.
n = np.array([[[10.0], [4.0]], [[4.0], [2.0]]])
ok.append(same("half-way between two thresholds", [float(x[0]) for x in judge.same_marks(n, 7)], [7.0, 3.0]))
w = judge.draws([f"2024-05-{d:02d}" for d in range(1, 31)])
ok.append(same("days of one block are drawn together", bool((np.abs(np.diff(w, axis=0)) > 0).any(1).sum() <= 6), True))
raise SystemExit(print("all right") if all(ok) else "something is wrong")
