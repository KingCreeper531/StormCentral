"""Tests on made-up tornadoes and warnings.  python -m pytest -q test_count.py"""
import numpy as np
import pandas as pd
import shapely

import count as C
import tornadoes as T


def piece(b, e, la0, lo0, la1, lo1, county, other=None, zone="CST-6", ef="EF1", day=1, length=5.0):
    s, o = county, other or (None, None)
    return dict(BEGIN_YEARMONTH=201505, BEGIN_DAY=day, BEGIN_TIME=b, END_YEARMONTH=201505, END_DAY=day, END_TIME=e, EVENT_ID=b * 1000 + s[1], STATE="X", STATE_FIPS=s[0], CZ_TYPE="C", CZ_FIPS=s[1], EVENT_TYPE="Tornado",
                CZ_TIMEZONE=zone, TOR_F_SCALE=ef, TOR_LENGTH=length, TOR_OTHER_CZ_STATE=o[0], TOR_OTHER_CZ_FIPS=o[1], BEGIN_LAT=la0, BEGIN_LON=lo0, END_LAT=la1, END_LON=lo1)


RAD = pd.DataFrame(dict(id=["AAA"], lon=[-88.0], lat=[35.0], since=[0]))
quiet = lambda *a: None


def made(*rows):
    r = T.clean(pd.DataFrame(rows).astype(dict(TOR_OTHER_CZ_FIPS=float)), quiet)
    return r, *T.build(r, RAD)


def test_joins_over_a_time_zone_line():
    # Alabama (CST) 17:00-17:10, goes on in Georgia (EST) 18:10-18:20, which is the same minute
    r, t, p = made(piece(1700, 1710, 33.0, -85.5, 33.05, -85.3, (1, 1), ("GA", 5)), piece(1810, 1820, 33.05, -85.3, 33.1, -85.1, (13, 5), zone="EST-5", ef="EF3"))
    assert len(t) == 1 and t.pieces[0] == 2 and t.ef[0] == 3 and t.minutes_long[0] == 20
    assert p.t.min() == t.b[0] and (np.diff(p.t) >= 0).all()


def test_named_neighbor_allows_more_time_and_unnamed_does_not():
    a, b = piece(1700, 1710, 33.0, -88.5, 33.05, -88.3, (1, 1), ("AL", 3)), piece(1718, 1725, 33.05, -88.3, 33.1, -88.1, (1, 3))
    assert len(made(a, b)[1]) == 1
    assert len(made(dict(a, TOR_OTHER_CZ_STATE=None, TOR_OTHER_CZ_FIPS=None), b)[1]) == 2


def test_two_tornadoes_in_one_county_stay_two():
    assert len(made(piece(1700, 1710, 33.0, -88.5, 33.05, -88.3, (1, 1)), piece(1711, 1725, 33.05, -88.3, 33.1, -88.1, (1, 1)))[1]) == 2


def test_odd_speed_keeps_only_the_start():
    r, t, p = made(piece(1700, 1700, 33.0, -88.5, 33.1, -88.3, (1, 1), length=12))
    assert len(p) == 1


def test_points_and_times():
    r, t, p = made(piece(1700, 1710, 33.0, -88.0, 33.09, -88.0, (1, 1)))
    assert len(p) == 12 and p.t.iloc[-1] - p.t.iloc[0] == 10 and T.far(p.lat[0], p.lon[0], p.lat[1], p.lon[1]) <= 1


def test_sun():
    m = lambda s: (pd.Timestamp(s) - T.EPOCH).total_seconds() / 60
    assert abs(T.sun(40.0, -105.0, m("2020-06-21 19:02")) - 73.4) < 0.2  # noon in Boulder at the solstice: 90 - 40 + 23.4
    assert abs(T.sun(35.1, -90.0, m("2020-12-16 12:00")) + 12) < 1  # Memphis, as the reader worked out


def box(a, b, lon0=-89.0, lon1=-87.0, event="X1"):
    return (event, a, b, shapely.box(lon0, 32, lon1, 34))


def leads(warn, t=1000, lon=-88.0):
    p = pd.DataFrame(dict(tor=[0], lat=[33.0], lon=[lon], t=[t]))
    c = C.cover(p, pd.DataFrame(warn, columns=["event", "a", "b", "shape"]))
    return [int(C.lead(c[k], p.t.to_numpy())[0]) for k in ("chain", "single")], bool(C.late(c["chain"], p.t.to_numpy())[0])


def test_plain_warning_and_edges():
    assert leads([box(980, 1010)]) == ([20, 20], False)
    assert leads([box(980, 1000)])[0] == [20, 20]  # its last minute
    assert leads([box(960, 999)])[0] == [-1, -1]
    assert leads([box(999, 1030)])[0] == [1, 1]
    assert leads([box(1000, 1030)]) == ([-1, -1], True)  # in the tornado's minute
    assert leads([box(1010, 1030)])[1] and not leads([box(1011, 1030)])[1]
    assert leads([box(980, 1010)], lon=-80.0)[0] == [-1, -1]


def test_update_cuts_the_point_out_and_puts_it_back():
    small = lambda a, b: box(a, b, -89.0, -88.5)
    assert leads([box(980, 995), small(995, 1010)])[0] == [-1, -1]
    assert leads([box(980, 985), small(985, 990), box(990, 1010)])[0] == [10, 10]
    assert leads([box(980, 990), box(990, 1010)])[0] == [20, 20]  # an update that keeps it


def test_two_warnings_and_gaps():
    assert leads([box(970, 1005), box(990, 1030, event="X2")])[0] == [30, 30]
    assert leads([box(960, 995), box(990, 1030, event="X2")])[0] == [40, 10]
    assert leads([box(960, 989), box(990, 1030, event="X2")])[0] == [40, 10]  # 1 minute apart
    assert leads([box(960, 988), box(990, 1030, event="X2")])[0] == [10, 10]  # 2 minutes


def test_one_tornado_average():
    p = pd.DataFrame(dict(tor=[0, 0, 0, 0, 1]))
    x = C.tornado(p, np.array([-1, 3, 10, 90, 5]), 2)
    assert x.under5.tolist() == [50, 0] and x.none.tolist() == [25, 0] and x.minutes.tolist() == [(0 + 3 + 10 + 60) / 4, 5]
    assert C.tornado(p, np.array([-1, 3, 10, 90, 5]), 2, np.array([0, 4])).under5.tolist() == [100, 0]


def test_held_and_empty_cell():
    y, cell = np.array([10, 20, 40.0]), np.array([0, 0, 1])
    assert np.isclose(C.held(y, cell, np.ones(3, bool), np.array([0.5, 0.5]))[0], 27.5)
    assert np.isclose(C.held(y, cell, np.array([1, 1, 0], bool), np.array([0.5, 0.5]))[0], 15)
    W, k = C.draws(np.array([1, 2, 3]), n=500)
    d = C.held(y, cell, np.ones(3, bool), np.array([0.5, 0.5]), W, k)
    assert np.isclose(d[0], 27.5) and np.isfinite(d).all() and np.allclose(W.sum(1), 3)


def test_slope_is_change_over_ten_years():
    assert np.isclose(C.slope(np.arange(11) * 0.7, range(2012, 2023)), 7)


def fake_list(n=6000, seed=1):
    r = np.random.default_rng(seed)
    return pd.DataFrame(dict(t=np.sort(r.integers(0, 10 ** 7, n)), tor=np.arange(n)))


def test_wrong_hours_are_found():
    p, r = fake_list(), np.random.default_rng(2)
    n = len(p)
    true = p.t.to_numpy()
    c = pd.DataFrame(dict(point=np.arange(n), a=true - r.integers(5, 25, n), b=true + r.integers(5, 25, n)))[r.random(n) < 0.6]
    wrong = r.random(n) < 0.08  # written an hour too early
    p["t"] = true - 60 * wrong
    h = C.hours(p, p, c)
    share = 100 * (wrong & np.isin(np.arange(n), c.point)).sum() / h["unwarned"].sum()
    low, high = C.surplus(h, 60)
    assert low - 1 <= share <= high + 3 and high - share < 3
    assert max(map(abs, C.surplus(h, -60) + C.surplus(h, -120))) < 2


def test_verdict():
    assert C.verdict(8, 2, 14, dict(a=5)) == "clear" and C.verdict(8, 2, 14, dict(a=3)).startswith("can't tell")
    assert C.verdict(8, -1, 14, {}) == "can't tell" and C.verdict(1, -3, 4, {}) == "no difference worth noting"
    assert C.verdict(1, -3, 4, {}, (-6, 7)) == "can't tell"
    assert C.verdict(8, 2, 14, {}, (-1, 15)) == "can't tell" and C.verdict(3, 1, 4, {}) == "small"
