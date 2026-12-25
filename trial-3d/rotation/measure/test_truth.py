"""python -m pytest trial-3d/rotation/measure/test_truth.py, or run it."""
import json
import os

import numpy as np

import truth
from cases import BANDS, EACH, km, nearest

HERE = os.path.dirname(os.path.abspath(__file__))


def test_days_run_from_noon_to_noon():
    t = lambda s: int(np.datetime64(s).astype("datetime64[s]").astype(int))
    assert truth.day_of(t("2021-05-04T11:59")) == "2021-05-03"
    assert truth.day_of(t("2021-05-04T12:00")) == "2021-05-04"


def test_the_place_moves_evenly_between_the_times():
    tor = dict(knots=[[0, 0], [600, 5], [1200, 20]], lat=[35, 35], lon=[-97, -97 + 20 / (111.195 * np.cos(np.radians(35)))])
    lon = lambda t: (truth.place(tor, t)[1] + 97) * 111.195 * np.cos(np.radians(35))
    assert abs(lon(300) - 2.5) < 0.01 and abs(lon(900) - 12.5) < 0.01
    assert truth.place(tor, -1) is None and truth.place(tor, 1201) is None


def test_every_case_is_open_and_no_day_is_in_both_parts():
    days = set(open(f"{HERE}/open-days.txt").read().split())
    cases = json.load(open(f"{HERE}/cases.json"))
    part = {}
    for c in cases:
        assert truth.day_of(c["a"]) in days and truth.day_of(c["b"]) in days
        assert part.setdefault(c["day"], c["part"]) == c["part"]
        t = c.get("tornado")
        lat, lon = truth.place(t, (t["t0"] + t["t1"]) / 2) if t else (c["seen"]["lat"], c["seen"]["lon"])
        r, miles = nearest(lat, lon)
        assert r == c["radar"] and BANDS[c["band"]][0] <= miles < BANDS[c["band"]][1]
    for kind in ("tornado", "no tornado"):
        for p, n in EACH.items():
            for b in range(4):
                assert sum((c["kind"], c["part"], c["band"]) == (kind, p, b) for c in cases) == n


if __name__ == "__main__":
    for k, f in list(globals().items()):
        if k.startswith("test_"):
            f()
            print("ok", k)
