"""Tests for question D on made-up tornadoes.  python -m pytest -q test_along.py"""
import numpy as np
import pandas as pd
import shapely

import along as A
import count as C
from test_count import made, piece


def one(*rows):
    r, t, p = made(*rows)
    return A.places(t, A.tracks(r))


def test_place_after_ten_minutes_one_piece():
    d, lost = one(piece(1700, 1720, 33.0, -88.0, 33.2, -88.0, (1, 1), length=13.8))
    assert len(d) == 1 and np.isclose(d.la1[0], 33.1) and d.t1[0] - d.t0[0] == 10 and np.isclose(d.la2[0], 33.2)


def test_uses_the_recorded_place_in_between():
    # slow in the first county, fast in the second: after 10 minutes at the county line, not in the middle
    a, b = piece(1700, 1710, 33.0, -88.0, 33.05, -88.0, (1, 1), ("AL", 3), length=3.5), piece(1710, 1720, 33.05, -88.0, 33.2, -88.0, (1, 3), length=10.4)
    d, _ = one(a, b)
    assert np.isclose(d.la1[0], 33.05) and d.recorded[0] == 0


def test_what_is_left_out():
    assert one(piece(1700, 1709, 33.0, -88.0, 33.1, -88.0, (1, 1)))[1]["short"] == 1
    assert one(piece(1700, 1710, 33.0, -88.0, 33.01, -88.0, (1, 1), length=0.7))[1]["stayed"] == 1
    assert one(piece(1700, 1712, 33.0, -88.0, 33.5, -88.0, (1, 1), length=34.5))[1]["odd"] == 1  # 170 mph
    d, _ = one(piece(1700, 1710, 33.0, -88.0, 33.1, -88.0, (1, 1), length=7))
    assert len(d) == 1 and d.la1[0] == d.la2[0]


def test_line_error():
    a, b = piece(1700, 1710, 33.0, -88.0, 33.05, -88.0, (1, 1), ("AL", 3), length=3.5), piece(1710, 1720, 33.05, -88.0, 33.2, -88.0, (1, 3), length=10.4)
    e = A.errors(A.tracks(made(a, b)[0]))
    assert len(e) == 1 and abs(e.km[0] - 5.56) < 0.05 and e.beside[0] < 0.1 and abs(e.minutes[0] + 5) < 0.1


def lead3(warn):
    d, _ = one(piece(1700, 1720, 33.0, -88.0, 33.2, -88.0, (1, 1), length=13.8))
    t0 = int(d.t0[0])
    w = pd.DataFrame([(e, t0 + a, t0 + b, shapely.box(-89, y0, -87, y1)) for e, a, b, y0, y1 in warn], columns=["event", "a", "b", "shape"])
    p = A.points(d)
    return C.lead(C.cover(p, w)["chain"], p.t.to_numpy()).tolist()


def test_warning_sent_on_the_way():
    assert lead3([("X", 3, 40, 32, 34)]) == [-1, 7, 17]
    assert lead3([("X", 7, 40, 32, 34)]) == [-1, 3, 13]  # after ten minutes there are only 3: still under 5
    assert lead3([("X", 10, 40, 32, 34)]) == [-1, -1, 10]


def test_old_warning():
    assert lead3([("OLD", -25, 5, 32, 33.05)]) == [25, -1, -1]  # sent for an earlier storm: the start is warned, the way isn't
    assert lead3([("OLD", -25, 30, 33.05, 34)]) == [-1, 35, 45]  # on already, but not over the start
    assert lead3([("OLD", -25, 5, 32, 34), ("NEW", 4, 40, 32, 34)]) == [25, 35, 45]


def many(n=400):
    v = [one(piece(1700, 1720, 33.0, -88.0, 33.2, -88.0, (1, 1), length=13.8))[0]] * n
    d = pd.concat(v, ignore_index=True)
    s = np.arange(n) // 2 * 1440
    for c in ("t0", "t1", "t2"):
        d[c] = d[c] + s
    d["day"], d["block"], d["first"] = d.day + s // 1440, 2010000 + np.arange(n) // 10, True
    return d


def test_count_finds_what_was_put_in(monkeypatch):
    monkeypatch.setattr(C, "DRAWS", 300)
    d, said = many(), []
    a, b, x = A.count(d, A.made_up(d, 0.5, 0.2, 3, alike=0.0), lambda *q: said.append(" ".join(map(str, q))))
    assert abs(a[0] - 50) < 8 and abs(b[0] - 20) < 6 and np.isclose(x[0], b[0] - a[0])
    assert "later only, warning on already': 0.0" in " ".join(said)


def test_words_and_answers():
    assert [A.word(x) for x in (9.9, 10, 25, 25.1)] == ["few", "some", "some", "many"]
    assert A.answer(-20, -23, -17, dict(a=-12)).startswith("fewer") and A.answer(-20, -23, -17, dict(a=-9)).startswith("can't tell")
    assert A.answer(-1, -3, 1, {}) == "can't tell"


def test_moved_places():
    d = many(50)
    m = A.moved(d, [2.0])
    assert len(m) == 250 and np.allclose(A.T.far(m.lat, m.lon, np.tile(d.la1, 5), np.tile(d.lo1, 5)), 2, atol=0.01)
