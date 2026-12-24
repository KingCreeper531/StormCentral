"""python test_columns.py: cases with a known answer."""
import numpy as np

import columns as C


def test_helicity():
    # Half a circle of radius 10 m/s around the storm's motion over 0-1 km: helicity is twice the area
    # swept. Straight lines between the heights cut a little off pi * 100: each step is worth 100 * sin(its angle).
    a = np.pi * np.clip(C.Z, 0, 1000) / 1000
    a[0] = 0
    U = np.stack([-10 * np.cos(a), 10 * np.sin(a)], 1)[None] + np.array([5.0, 3.0])
    s = C.srh(U, np.array([5.0]), np.array([3.0]), 1000)[0]
    assert abs(s - 100 * np.sin(np.diff(a)).sum()) < 1e-6 and 290 < s < 315, s  # turning to the right with height: positive


def test_straight_through_motion():
    U = np.stack([C.Z / 100, 0 * C.Z], 1)[None]
    assert abs(C.srh(U, np.array([3.0]), np.array([0.0]), 1000)[0]) < 1e-9
    w = C.wind(U, np.array([3.0]), np.array([0.0]), "")
    assert w["angle"][0] < 1e-3
    # Inflow from the south, shear to the east: all lengthwise.
    w = C.wind(U + np.array([0, 10.0]), np.array([0.1]), np.array([0.0]), "")
    assert w["angle"][0] > 89 and w["share500"][0] > 0.9 and w["srh500"][0] > 0, w


def test_newest_is_never_later():
    who, when = np.array([0, 0, 0, 2, 2]), np.array([10.0, 20, 30, 5, 50])
    ask, cut = np.array([[0, 1, 2], [0, 2, -1]]), np.array([[25.0], [4.0]])
    assert C.newest(who, when, 3, ask, cut).tolist() == [[1, -1, 3], [-1, -1, -1]]


if __name__ == "__main__":
    for k, f in list(globals().items()):
        if k.startswith("test_"):
            f()
            print(k, "ok")
