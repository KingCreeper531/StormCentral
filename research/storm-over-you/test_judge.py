"""python -m pytest -q test_judge.py : made-up storms only"""
import numpy as np
import pandas as pd
import shapely

import judge as J
from limits import LIMITS, never_touched


def storm(**k):
    return dict(dict(t="2021-01-05T10:00", lat=40.0, lon=-80.0, dbz=52, top=12.0, vil=3, poh=0, posh=0, hail=0, meso=np.nan, tvs=0), **k)


def said(cells, **k):
    return dict(dict(t="2021-01-05T10:00", day="2021-01-05", place=1, what="over", word="surely", cells=cells, lat=40.0, lon=-80.0, lit=False, before=False, temp=36.0, zero=1.0, named=False), **k)


none = pd.DataFrame(dict(a=pd.to_datetime([]), b=pd.to_datetime([]), shape=[]))
w = pd.DataFrame(dict(a=pd.to_datetime(["2021-01-05T09:50"]), b=pd.to_datetime(["2021-01-05T10:10"]), shape=[shapely.box(-81, 39, -79, 41)]))


def go(cells, s, limit, w=None):
    w = w if w is not None else pd.DataFrame(dict(a=pd.to_datetime(["2000-01-01"]), b=pd.to_datetime(["2000-01-02"]), shape=[shapely.box(0, 0, 1, 1)]))
    d, x = J.join(pd.DataFrame(s), pd.DataFrame(cells), w)
    return J.stays(d, x, LIMITS[limit]).tolist()


def test_altoona_loses_the_word_and_a_real_one_keeps_it():
    assert go([storm(), storm(top=30.0)], [said([0]), said([1]), said([0, 1])], "top 20") == [False, True, True]


def test_never_touched():
    c = [storm(tvs=1), storm(meso=5), storm(hail=0.5), storm(posh=30), storm(meso=4)]
    assert go(c, [said([i]) for i in range(5)], "top 20") == [True] * 4 + [False]
    assert go([storm()], [said([0])], "top 20", w) == [True]


def test_unknown_stays():
    assert go([storm(top=np.nan), storm(poh=np.nan)], [said([0]), said([1])], "top 20") == [True, False]
    assert go([storm(poh=np.nan)], [said([0])], "hail chance") == [True]


def test_pairs_and_lightning_before():
    assert go([storm()], [said([0]), said([0], temp=60.0), said([0], before=True)], "top 20 or 50 F") == [False, True, False]
    assert go([storm()], [said([0]), said([0], before=True)], "top 20, or lightning before") == [False, True]
    assert go([storm(top=12.0)], [said([0], zero=1.0), said([0], zero=8.0)], "top 10 above freezing") == [True, False]


def test_choice_finds_what_was_put_in():
    r = np.random.default_rng(0)
    c, s = [], []
    for i in range(3000):
        lit = r.random() < 0.4
        day = f"2021-{1 + i % 12:02d}-{1 + i // 12 % 20:02d}"
        c.append(storm(t=f"{day}T10:{i // 240:02d}", top=r.uniform(21, 40) if lit else r.uniform(5, 26)))
        s.append(said([0], t=c[-1]["t"], day=day, lit=lit, temp=r.uniform(20, 80)))
    c, s = pd.DataFrame(c), pd.DataFrame(s)
    s["cells"] = [[k] for k in c.groupby("t").cumcount()]
    d, x = J.join(s, c, w[:0].reindex([0]).assign(a=pd.Timestamp("2000-01-01"), b=pd.Timestamp("2000-01-02"), shape=[shapely.box(0, 0, 1, 1)]))
    T, ok, best, pick = J.choose(d, x, J.Days(d.day))
    assert pick == "top 20" and "top 25" not in ok and T["top 20"]["lost"][0] == 0 and abs(T["top 20"]["away_cold"][0] - 71) < 6


def test_share_weights_months():
    # one day in a month with one drawn day counts as much as two days in a month with two
    D = J.Days(["2021-01-01", "2021-03-01", "2021-03-02"])
    assert np.isclose(D.share([1, 0, 0])[0], 50)


def test_the_whole_printing(monkeypatch, capsys):
    r, c, s = np.random.default_rng(0), [], []
    for i in range(300):
        day = f"2021-{1 + i % 12:02d}-{1 + i // 12 % 20:02d}"
        c.append(storm(t=f"{day}T10:{i // 240:02d}", top=r.uniform(5, 40), day=day, lit=False, temp=40.0, zero=3.0, named=False, before=False))
        s.append(said([0], t=c[-1]["t"], day=day, lit=c[-1]["top"] > 25, temp=r.uniform(20, 80), named=i % 10 == 0, what="over" if i % 3 else "comes"))
    c, s = pd.DataFrame(c), pd.DataFrame(s)
    s["cells"] = [[k] for k in c.groupby("t").cumcount()]
    w = pd.DataFrame(dict(a=[pd.Timestamp("2000-01-01")], b=[pd.Timestamp("2000-01-02")], shape=[shapely.box(0, 0, 1, 1)]))
    monkeypatch.setattr(J, "load", lambda F, h: (s, c, w))
    J.main("x", "choose")
    out = capsys.readouterr().out
    assert "chosen top 25 |" in out and "WINTER with lightning, December to February" in out and "NAMED DAYS" in out and "EACH STORM ONCE" in out
    J.main("x", "test", "top 25")
    assert "LIMIT top 25: lost   0.0" in capsys.readouterr().out
