"""python -m pytest -q test_judge.py : made-up storms only"""
import importlib.util
import os

import numpy as np
import pandas as pd

spec = importlib.util.spec_from_file_location("way_judge", os.path.join(os.path.dirname(os.path.abspath(__file__)), "judge.py"))
J = importlib.util.module_from_spec(spec)
spec.loader.exec_module(J)


def case(**k):
    return dict(dict(kind="told", day="2021-01-05", block="2021-01-05T10:00", named=False, place=0, lat=42.0, lon=-71.0, m=0.0, end=60.0, t=pd.Timestamp("2021-01-05T10:00"), eta=30, again=False, storms=1, whole=True, lit=False, before=False, storm10=False, storm20=False, report=False,
                     temp=36.0, zero=1.0, warned=False, warning=False, always=False, thunder=np.nan, fake=False), **k)


def entry(n, **k):
    return dict(dict(n=n, lat=41.8, lon=-71.3, dbz=52, top=12.0, vil=3, poh=0, posh=0, hail=0, meso=np.nan, tvs=0, frm=225.0, kt=30.0), **k)


def test_flash_near_a_place_and_time():
    f = np.array([[42.0, -70.75, 40.0], [42.1, -71.0, 5.0]])  # 21 km and 11 km off, sorted by latitude
    assert J.flash(f, 42, -71, 0, 10, 16.1) and not J.flash(f, 42, -71, 6, 60, 16.1) and J.flash(f, 42, -71, 6, 60, 32.2)


def test_stays():
    c, e = pd.DataFrame([case(), case(storm10=True), case(always=True), case(temp=60.0), case()]), pd.DataFrame([entry(0), entry(1), entry(2), entry(3), entry(4), entry(4, top=30.0)])
    assert J.stays(c, e, "top 20").tolist() == [False, False, True, False, True]  # one entry of a storm is enough
    assert J.stays(c, e, "flash 10 miles from the storm").tolist() == [False, True, True, False, False]
    assert J.stays(c, e, "top 20 or 50 F or flash 10 miles from the storm").tolist() == [False, True, True, True, True]
    assert J.stays(pd.DataFrame([case(temp=np.nan)]), pd.DataFrame([entry(0)]), "50 F").tolist() == [True]


def test_never_touched():
    f = lambda **k: J.never(pd.DataFrame([entry(0), entry(0, **k)]))
    assert f(tvs=1) and f(meso=5) and f(hail=0.5) and f(posh=30) and not f(meso=4) and not f()


def test_part_keeps_storms_with_their_cases():
    c, e = pd.DataFrame([case(place=i) for i in range(4)]), pd.DataFrame([entry(i, top=10.0 + i) for i in range(4)])
    q, f = J.part(c, e, [False, True, False, True])
    assert q.place.tolist() == [1, 3] and f.n.tolist() == [0, 1] and f.top.tolist() == [11, 13]


def test_the_same_storm_twice():
    # 30 knots from the southwest: 27.8 km in half an hour
    k = 30 * 1.852 / 2 / 111.195 * np.sqrt(0.5)
    later = dict(lat=41.8 + k, lon=-71.3 + k / np.cos(np.radians(41.8)))
    c = pd.DataFrame([case(), case(m=30.0), case(m=30.0, place=1), case(m=45.0), case(m=95.0)])
    e = pd.DataFrame([entry(0), entry(1, **later), entry(2, **later), entry(3, lat=43.0), entry(4)])
    assert J.twice(c, e).tolist() == [False, True, False, False, False]


def made(n=3000, seed=0):
    r, c, e = np.random.default_rng(seed), [], []
    for i in range(n):
        real = r.random() < 0.4
        day = f"2021-{1 + i % 12:02d}-{1 + i // 12 % 20:02d}"
        c.append(case(day=day, block=f"{day}T10:00", place=i, kind="told" if i % 2 else "lines", lit=real, storm10=real and r.random() < 0.98, storm20=real or r.random() < 0.05, temp=r.uniform(20, 80), thunder=float(real) if i % 3 else np.nan))
        e.append(entry(i, top=r.uniform(5, 40)))
    return pd.DataFrame(c), pd.DataFrame(e)


def test_finds_what_was_put_in(capsys):
    c, e = made()
    out = J.main(c, e, "learn")
    assert out == dict(lines="flash 10 miles from the storm", told="flash 10 miles from the storm") or out["lines"].startswith("flash") and out["told"].startswith("flash")
    said = capsys.readouterr().out
    assert "THE NOTIFICATION" in said and "of the same storm as an earlier one" in said


def test_the_test_says_yes_and_no(capsys):
    c, e = made(seed=1)
    J.main(c, e, "test", dict(lines="flash 20 miles from the storm", told="top 25"))
    said = capsys.readouterr().out
    assert "    HOLDS" in said and "DOESN'T HOLD" in said
