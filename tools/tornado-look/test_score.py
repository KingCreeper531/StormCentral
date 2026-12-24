"""The scoring rules on an invented storm, where every answer is known. Run: python test_score.py"""
import numpy as np
import pandas as pd
from shapely.geometry import box

import score as S
import storms
import truth

T0 = 1_650_000_000 // 86400 * 86400 + 12 * 3600  # a day's beginning, 12 UTC
EAST = 0.015  # km/s, 54 km/h


def scans(minutes, scores, tvs=()):
    """A storm at 35 N moving east."""
    t = T0 + 60 * np.array(minutes, float)
    lat, lon = zip(*(truth.moved(35.0, -97.0, EAST * (x - T0), 0.0) for x in t))
    return pd.DataFrame({"t": t, "start": t, "ready": [S.ready(x, [None] * 4) for x in t], "score": scores, "tvs": [m in tvs for m in minutes], "lat": lat, "lon": lon, "u": EAST, "v": 0.0, "radar": "TLX"})


def tornado(minute, north_km, long=0, id="a", ef=1):
    at = lambda m: truth.moved(35.0, -97.0, EAST * 60 * m, north_km)
    p = [T0 + 60 * minute, T0 + 60 * (minute + long), *at(minute), *at(minute + long), ef, id]
    return {"id": id, "t0": p[0], "t1": p[1], "lat": p[2], "lon": p[3], "ef": ef, "pieces": [p], "day": "d"}


def count(cases, source, th, tor):
    n, first = S.evaluate(cases, source, th, ["d"], tor, {"d": T0})
    return n[:, :, 0].astype(int).tolist(), first


def main():
    case = lambda g, tor, w=(): S.Case("d", g, tor, list(w))
    m = [60, 65, 70, 100, 105]
    p = [0.9, 0.1, 0.9, 0.9, 0.9]
    # Ready 7.5 minutes after each scan. Marks at 67.5 and 107.5; the ones at 77.5 and 112.5 belong to them.
    c = case(scans(m, p), [])
    assert [(t - T0) / 60 for t in S.marks(c.network, 0.5)] == [67.5, 107.5]
    # Two in a row: only 105 follows a high one within 12 minutes (70 follows .1).
    assert [(t - T0) / 60 for t in S.marks(c.two, 0.5)] == [112.5]
    # A tornado 9 km from the storm 97 minutes in is right for the first mark, one after 98 minutes for none before 103.
    for minute, north, right, found in ((97, 9, 1, 1), (97, 11, 0, 0), (98, 9, 0, 0), (103, 9, 1, 1), (62, 0, 0, 0), (63, 0, 1, 1), (138, 0, 0, 0), (137, 0, 1, 1)):
        t = [tornado(minute, north)]
        n, first = count([case(scans(m, p), t)], "network", [0.5], t)
        assert n[0] == [2] and n[1] == [right] and n[2] == [found], (minute, north, n)
    # One tornado, two marks that are right (a long track): found once, minutes ahead from the first.
    t = [tornado(90, 0, long=30, ef=2)]
    n, first = count([case(scans(m, p), t)], "network", [0.5, 0.95], t)
    assert n == [[2, 0], [2, 0], [1, 0], [1, 0]] and S.ahead(first[0], t).tolist() == [22.5]
    # TVS 7 minutes after the scan; warnings from their issue time, one mark each, only when they hold the storm.
    warn = lambda a, b, lon0, lon1: {"t0": T0 + 60 * a, "t1": T0 + 60 * b, "area": box(lon0, 34.5, lon1, 35.5)}
    ws = [warn(55, 95, -98, -95), warn(80, 90, -90, -89), warn(300, 330, -98, -95)]
    c = case(scans(m, p, tvs=(65,)), t, ws)
    assert [(x - T0) / 60 for x in S.marks(c.tvs, 1)] == [72] and [(x - T0) / 60 for x in c.warned] == [55]
    # Of two right marks one came while the warning was on.
    assert S.unwarned([c], "network", 0.5, t, ws, {"d": T0}) == {"d": (1, 2)}
    # KDP is waited for up to 12 minutes, velocity as long as it takes.
    s = float(T0)
    assert S.ready(s, [s + 60, s + 500, s + 60, s + 60]) == s + 530 and S.ready(s, [s + 60, s + 800, s + 60, s + 60]) == s + 450 and S.ready(s, [None, None, s + 60, s + 900]) == s + 930
    # Linking: two radars, a storm moving 54 km/h, another one 30 km north, and a gap of more than 20 minutes.
    a = scans([0, 5, 10, 15, 40], [0] * 5)
    b = a.copy()
    b["lat"] += 0.27
    b["radar"] = "VNX"
    e = pd.concat([a, b]).sort_values(["t", "radar"], kind="stable").reset_index(drop=True)
    k = storms.link(e.assign(t=e.t.astype(int)))
    assert k.groupby("radar").storm.nunique().tolist() == [2, 2] and k.storm.nunique() == 4
    # The same marks with the threshold in between.
    n = np.array([[[10.0], [6.0]], [[4.0], [3.0]]])
    assert [float(x[0]) for x in S.same_marks(n, 8)] == [8.0, 3.5]
    print("all right")


if __name__ == "__main__":
    main()
