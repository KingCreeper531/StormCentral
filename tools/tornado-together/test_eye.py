"""eye.py on made-up marks, tornadoes and warnings, whose answers are known:  python test_eye.py     (reads no real one)"""
import numpy as np
import pandas as pd
import shapely

import eye
from eye import J

DAY = "2024-05-20"
B = J.prepare.run.begins(DAY)
KM = J.KM
E = lambda lat: KM * np.cos(np.radians(lat))


def mark(minute, lat, lon, score, name, east=0.0):
    return {"day": DAY, "t": B + 60 * minute, "lat": lat, "lon": lon, "east": east, "north": 0.0, "score": score, "id": name}


def tornado(minute, lat, lon, ef=1, long=5, day=DAY):
    b = J.prepare.run.begins(day)
    a, z = int(b + 60 * minute), int(b + 60 * (minute + long))
    return {"t0": a, "t1": z, "ef": ef, "id": f"{day}{minute}{lat}{lon}", "lat": lat, "lon": lon, "day": day, "pieces": [[a, z, lat, lon, lat, lon, ef, "x"]]}


def warning(minute, long, lat, lon, half=0.2, day=DAY):
    b = J.prepare.run.begins(day)
    return {"t0": int(b + 60 * minute), "t1": int(b + 60 * (minute + long)), "area": shapely.box(lon - half, lat - half, lon + half, lat + half), "id": f"{day}{minute}{lat}{lon}"}


none = lambda: {s: pd.DataFrame(columns=["day", "t", "lat", "lon", "east", "north", "score", "id"]).astype({"t": float}) for s in ("probtor", "probtor_listed")}
LEV = {"version 2": ({"strong": 0.5, "low 2": 0.1})}


def day(marks, tor, war, prob=None, days=(DAY,)):
    q = pd.DataFrame(marks, columns=["day", "t", "lat", "lon", "east", "north", "score", "id"])
    r = eye.one_day((DAY, {"version 2": (q, LEV["version 2"])}, prob or none(), sorted(tor, key=lambda x: x["t0"]), war, list(days)))
    return r | {"there": True}


def test_boxes():
    key = "version 2", "low 2"
    marks = [
        mark(200, 30, -90, 0.2, "a"), mark(215, 30, -90, 0.6, "a"),   # low, strong a quarter of an hour later; tornado after 25; no warning
        mark(200, 33, -90, 0.2, "b"),                                  # low only; tornado after 10; a warning after 5
        mark(200, 36, -90, 0.2, "c"),                                  # low only; tornado after 10 without a warning
        mark(200, 39, -90, 0.2, "d"),                                  # nothing comes
        mark(200, 42, -90, 0.2, "e"),                                  # inside a warning, a tornado on the ground already
        mark(200, 45, -90, 0.2, "f"),                                  # 5 km beside a warning; nothing comes
        mark(200, 48, -90, 0.2, "g"),                                  # a warning ended 5 minutes ago
        mark(20, 27, -90, 0.2, "h"),                                   # too near to the edge of the day
        mark(200, 27, -90, 0.2, "i", east=20.0),                       # moves into a warning issued 24 km further on, 20 minutes later
    ]  # fmt: skip
    tor = [tornado(225, 30, -90, 3), tornado(210, 33, -90), tornado(210, 36, -90), tornado(196, 42, -90, 0, 10), tornado(500, 25, -90), tornado(30, 28, -90)]
    war = [warning(205, 30, 33, -90), warning(190, 40, 42, -90), warning(190, 40, 45, -90 - 0.2 - 5 / E(45)), warning(170, 25, 48, -90), warning(220, 30, 27, -90 + 24 / E(27), 0.05)]
    r = day(marks, tor, war)
    m = {i: x for i, x in enumerate(r["lists"][key]["marks"])}
    assert len(m) == 8, len(m)  # the one at the edge is out; strong "a" has its own list
    assert len(r["tornadoes"]) == 5 and len(r["lists"]["version 2", "strong"]["marks"]) == 1
    all_ = r["lists"][key]["marks"]
    assert r["edge"] == [1, 0] and r["lists"][key]["edge"] == 1
    assert sum(x[0] for x in all_) == 1  # e
    assert sum(x[1] for x in all_) == 2  # and g
    assert sum(x[2] for x in all_) == 3  # and f
    assert sum(x[3] for x in all_) == 4 and sum(x[4] for x in all_) == 3  # a b c e; e has none to come
    assert sorted(x[6] for x in all_ if x[6] == x[6]) == [5.0, 20.0], "b, and i that has moved there"
    S = eye.Sums([DAY], [r], {DAY: 1.0})
    c = eye.part_c(S, key)
    # 5 tornadoes: b warned; a strong; c low only; e and the one at 500 nothing (e's warning came before it touched down)
    share = [float(x.split()[0]) for x in c[:5]]
    assert share == [40, 20, 20, 20, 20], share
    assert c[5].startswith("20 ") and "middle 5 min" in c[5], c[5]  # b: the low mark 5 minutes before the warning
    assert c[-2:] == [1, 0]
    x, new = eye.limits(S, key)
    assert x["their number"] == 2 and new == 40 and x["right of 100"].startswith("50 ")  # a and c; 3 of 6 right (e and g had a warning)


def test_warnings():
    key = "version 2", "low 2"
    marks = [mark(210, 30, -90, 0.2, "a"), mark(190, 33, -90, 0.2, "b"), mark(230, 36, -90, 0.2, "c"), mark(150, 39, -90, 0.2, "d")]
    war = [warning(200, 40, x, -90) for x in (30, 33, 36, 39, 42)]
    tor = [tornado(209, 30, -90, long=1), tornado(235, 30, -90), tornado(229, 33, -90), tornado(265, 36, -90), tornado(215, 42, -90 - 0.2 - 8 / E(42)), tornado(216, 42, -90 - 0.2 - 12 / E(42))]
    w = day(marks, tor, war)["lists"][key]["warnings"]
    assert [x[0] for x in w] == [10, 0, 30, -1, -1]  # b was there already; d's mark had ended
    n, s = eye.boxes({"lists": {key: {"warnings": w}}}, key)
    assert s.tolist() == [3, 2, 2, 1], s  # a and b; c's comes after 35 minutes; without: the one 8 km beside
    assert n[0].nonzero()[0].tolist() == [0, 10, 30] and n[2, 0] == 4 and n[2, 10] == 3 and n[2, 30] == 2


def world(skill, seed, days=60):
    """Long warnings (90 min) have tornadoes more often than short ones (30). Marks come at any minute alike; with `skill` more often where a tornado is due."""
    r, res, key = np.random.default_rng(seed), [], ("version 2", "low 2")
    names = [str(d.date()) for d in pd.date_range("2024-01-01", periods=days * 5, freq="D")][::5]
    for _ in names:
        W = []
        for _ in range(60):
            long = r.random() < 0.5
            n = 90 if long else 30
            due = np.flatnonzero(r.random(n + 30) < (0.02 if long else 0.002))
            y = [bool(((due > z) & (due <= z + 30)).any()) for z in range(n)]
            p = 0.015 * np.where(y, 4 if skill else 1, 1)
            at = np.flatnonzero(r.random(n) < p)
            W.append((int(at[0]) if len(at) else -1, y, False))
        res.append({"lists": {key: {"warnings": W}}, "tornadoes": []})
    return eye.part_b(eye.Sums(names, res, dict.fromkeys(names, 1.0)), key)


def test_fair():
    r = [world(False, k) for k in range(8)]
    simple, fair = (np.mean([float(x[c].split()[0]) for x in r]) for c in ("simple, times", "fair, times"))
    print(f"marks without any skill, warnings with: the simple way {simple:.2f} times, the fair way {fair:.2f}")
    assert simple > 1.15 and abs(fair - 1) < 0.05 and not any(x["at 1.5 or more"] for x in r)
    x = world(True, 1)
    print("marks with skill:", x["fair, times"])
    assert x["at 1.5 or more"]


def test_probtor():
    """The same rows as ProbTor's and as the list's: no difference. A list of right marks against a ProbTor of wrong ones: all the difference."""
    r = np.random.default_rng(3)
    names = [str(d.date()) for d in pd.date_range("2024-01-01", periods=40 * 5, freq="D")][::5]
    good, same = [], []
    for _ in names:
        n = np.zeros((2, len(J.PROBTOR)))
        n[0] = np.linspace(30, 0, n.shape[1])
        n[1] = n[0] / 5
        m = lambda k, y: [(False, False, False, z < y, z < y, False, np.nan, True) for z in range(k)]
        base = {"tornadoes": [(False, False)] * 5, "there": True, "probtor": {"probtor": n, "probtor_listed": n}}
        T = [(True, 600.0, True, False, np.nan)] + [(False, -np.inf, False, False, np.nan)] * 4
        k = int(r.integers(1, 4))
        good.append(base | {"lists": {("version 2", "low 2"): {"marks": m(5 * k, 3 * k), "tornadoes": T, "warnings": []}}})
        same.append(base | {"lists": {("version 2", "low 2"): {"marks": m(5 * k, k), "tornadoes": T, "warnings": []}}})
    a, b = (eye.limits(eye.Sums(names, x, dict.fromkeys(names, 1.0)), ("version 2", "low 2"))[0] for x in (good, same))
    assert a["2"] and a["all three"] and not b["2"], (a, b)
    assert abs(float(b["right of 100 more than ProbTor, all its storms"].split()[0])) < 0.2, b


def test_as_many():
    """The same as the judge's own way, on numbers that don't only fall."""
    r = np.random.default_rng(5)
    for _ in range(300):
        n = np.maximum(np.linspace(40, 0, 12) + r.normal(0, 3, 12), 0)
        p = np.stack([n, n * r.uniform(0, 0.5, 12)])
        goal = r.uniform(1, n.max())
        assert abs(eye.at_as_many(p, goal) - J.same_marks(p[:, :, None], goal)[1][0]) < 1e-9
    assert np.isnan(eye.at_as_many(p, 1000))


def test_real_shape():
    """The whole of `report` on a few made-up days, and that days not named are dropped at their edge."""
    assert eye.clean(DAY, B + 1800, {DAY, "2024-05-19"}) and not eye.clean(DAY, B + 1800, {DAY}) and not eye.clean(DAY, B + 86400 - 60, {DAY}) and eye.clean(DAY, B + 86400 - 60, {DAY, "2024-05-21"})
    lev = {"version 2": LEV["version 2"]}
    r = [day([mark(200, 30, -90, 0.2, "a"), mark(215, 31, -90, 0.6, "b")], [tornado(210, 30, -90)], [warning(205, 30, 31, -90)]) for _ in range(12)]
    names = [str(d.date()) for d in pd.date_range("2024-01-01", periods=60, freq="D")][::5]
    eye.report(names, r, dict.fromkeys(names, 1.0), lev)


if __name__ == "__main__":
    for k, f in list(globals().items()):
        if k.startswith("test_"):
            f()
            print(k, "right", flush=True)
