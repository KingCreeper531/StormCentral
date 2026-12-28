"""Tests for question D on made-up tornadoes.  python -m pytest -q test_along.py"""
import io
import os
import shutil
import subprocess
import sys
import zipfile

import numpy as np
import pandas as pd
import pytest
import shapefile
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
    return C.lead(C.cover(p, w)["chain"], p.t.to_numpy()).tolist()[:3]


def test_warning_sent_on_the_way():
    assert lead3([("X", 3, 40, 32, 34)]) == [-1, 7, 17]
    assert lead3([("X", 7, 40, 32, 34)]) == [-1, 3, 13]  # after ten minutes there are only 3: still under 5
    assert lead3([("X", 10, 40, 32, 34)]) == [-1, -1, 10]


def test_old_warning():
    assert lead3([("OLD", -25, 5, 32, 33.05)]) == [25, -1, -1]  # sent for an earlier storm: the start is warned, the way isn't
    assert lead3([("OLD", -25, 30, 33.05, 34)]) == [-1, 35, 45]  # on already, but not over the start
    assert lead3([("OLD", -25, 5, 32, 34), ("NEW", 4, 40, 32, 34)]) == [25, 35, 45]


def many(n=400, days=True):
    """n tornadoes, each running 33.0 to 33.2 N in 20 minutes, on days of their own by twos"""
    r, t, p = made(piece(1700, 1720, 33.0, -88.0, 33.2, -88.0, (1, 1), length=13.8))
    tr = A.tracks(r)
    d, way = A.places(t, tr)[0], None
    way = A.rest(d, tr)
    e = pd.concat([d] * n, ignore_index=True)
    s = np.arange(n) // 2 * 1440
    for c in ("t0", "t1", "t2"):
        e[c] = e[c] + s
    e["day"], e["block"], e["first"] = e.day + s // 1440, 2010000 + np.arange(n) // 10, True
    e["strength"], e["recorded"] = 2, 0  # so that no check is empty
    w = pd.concat([way.assign(tor=i, t=way.t + s[i]) for i in range(n)], ignore_index=True)
    return e, w


def run(d, way, rows, monkeypatch):
    """rows: (tornado, event, from, to, south, north), minutes after its start"""
    monkeypatch.setattr(C, "DRAWS", 300)
    w = pd.DataFrame([(e, int(d.t0[i]) + a, int(d.t0[i]) + b, shapely.box(-89, y0, -87, y1)) for i, e, a, b, y0, y1 in rows], columns=["event", "a", "b", "shape"])
    said = []
    out = A.count(d, way, A.overlay(d, way, [1.0], lambda y: w), lambda *q: said.append(" ".join(map(str, q))))
    return out, "\n".join(said)


# two tornadoes share each day and place here, so warnings are laid for both of a pair alike
pairs = lambda n, share: [i for i in range(0, n, 2) if (i // 2) % 100 < share]


def test_rest_of_the_way():
    d, way = many(1)
    assert way.t.min() == d.t1[0] and way.t.max() == d.t2[0] and np.isclose(way.lat.iloc[-1], 33.2) and np.isclose(way.lat.iloc[0], 33.1) and len(way) == 13


def test_count_finds_what_was_put_in(monkeypatch):
    d, way = many()
    out, said = run(d, way, [(i, f"E{i}", -20, 40, 32, 34) for i in pairs(400, 70)] + [(i, f"L{i}", 2, 40, 32, 34) for i in range(0, 400, 2) if 70 <= (i // 2) % 100 < 90], monkeypatch)
    assert np.isclose(out["later"][0], 10) and np.isclose(out["start"][0], 30)
    assert "'only later, sent after it began': 20.0" in said and "'at neither': 10.0" in said and "fewer with less than 5 minutes or none, and fewer without any warning" in said


def test_four_minutes_ahead_is_not_without_warning(monkeypatch):
    d, way = many(100)
    out, said = run(d, way, [(i, f"E{i}", -4, 40, 32, 34) for i in range(0, 100, 2)], monkeypatch)
    assert out["start"][0] == 100 and out["later"][0] == 0
    assert "fewer with less than 5 minutes or none" in said and "fewer without any warning" not in said
    assert "the start itself ten minutes later: under 5 or none 0.0" in said  # all of the fall is the ten minutes


def test_old_warning_of_another_storm_is_named(monkeypatch):
    d, way = many(100)
    out, said = run(d, way, [(i, f"O{i}", -25, 40, 33.05, 34) for i in range(0, 100, 2)], monkeypatch)
    assert out["later"][0] == 0 and out["vote"]["only warnings that have to do with this tornado"][0] == 100 and out["bad"]
    assert "'only later, on already but not over the start': 100.0" in said
    _, said = run(d, way, [(i, f"O{i}", -25, 3, 33.05, 34) for i in range(0, 100, 2)] + [(i, f"N{i}", 3, 40, 32, 34) for i in range(0, 100, 2)], monkeypatch)
    assert "'only later, sent after it began': 100.0" in said  # joined to an old one, but sent for this one
    _, said = run(d, way, [(i, f"N{i}", 0, 40, 32, 34) for i in range(0, 100, 2)], monkeypatch)
    assert "'only later, sent in the minute it began': 100.0" in said


def test_wrong_hours_are_taken_off(monkeypatch):
    d, way = many(400)
    # 10 of 100 written an hour early: their warning lies an hour later. 5 of 100 really had none
    out, _ = run(d, way, [(i, f"E{i}", *((-20, 40) if (i // 2) % 100 < 85 else (40, 100)), 32, 34) for i in pairs(400, 95)], monkeypatch)
    assert np.isclose(out["later"][0], 15) and abs(out["wrong"] - 40) < 6 and abs(out["vote"]["wrong hours taken off"][0] - 5) < 2


def test_words_and_answers():
    assert [A.word(x) for x in (9.9, 10, 25, 25.1)] == ["no word (under 10)", "some", "some", "many"]
    assert A.words(8, 12) == "no word (under 10)" and A.words(23, 27) == "some to many" and A.words(12, 20) == "some"
    assert A.stands(24, dict(a=26.9, b=28, c=12)) == ["b"]
    less, not_less = (-5, -1), (-2, 1)
    assert A.answer(-20, -23, -17, dict(a=-12), not_less) == "fewer with less than 5 minutes or none" and "without any" in A.answer(-20, -23, -17, {}, less)
    assert A.answer(-20, -23, -17, dict(a=-9), less).startswith("can't tell") and A.answer(-1, -3, 1, {}, less) == "can't tell"


def test_moved_places():
    d, _ = many(50)
    m = A.moved(d, [2.0])
    assert len(m) == 250 and np.allclose(A.T.far(m.lat, m.lon, np.tile(d.la1, 5), np.tile(d.lo1, 5)), 2, atol=0.01)


def write(path, rows):
    """A yearly file as Iowa State makes it"""
    f = {k: io.BytesIO() for k in ("shp", "shx", "dbf")}
    w = shapefile.Writer(**f, shapeType=shapefile.POLYGON)
    for k in ("WFO", "PHENOM", "SIG", "GTYPE", "STATUS", "ISSUED", "EXPIRED", "POLY_BEG", "POLY_END"):
        w.field(k, "C", 20)
    w.field("ETN", "N", 8), w.field("VTEC_YR", "N", 8)
    clock = lambda m: (C.EPOCH + pd.Timedelta(minutes=int(m))).strftime("%Y%m%d%H%M")
    for etn, a, b, y0, y1, kind in rows:
        w.poly([[[-89, y0], [-89, y1], [-87, y1], [-87, y0], [-89, y0]]])
        w.record(WFO="BMX", PHENOM="TO", SIG="W", GTYPE=kind, STATUS="NEW", ISSUED=clock(a), EXPIRED=clock(b), POLY_BEG=clock(a), POLY_END=clock(b), ETN=etn, VTEC_YR=int(clock(a)[:4]))
    w.close()
    with zipfile.ZipFile(path, "w") as z:
        for k, v in f.items():
            z.writestr(f"wwa.{k}", v.getvalue())


def test_rehearsal_with_files(tmp_path, monkeypatch):
    monkeypatch.setattr(C, "DRAWS", 100)
    d, way = many(2)
    t0 = int(d.t0[0])
    (tmp_path / "iem").mkdir()
    # over the start only from 20 minutes before, cut back at minute 5, a second warning from minute 4. A county row and an ended one don't count
    write(tmp_path / "iem/TO_2015.zip", [(7, t0 - 20, t0 + 5, 32, 34, "P"), (7, t0 + 5, t0 + 30, 32, 33.05, "P"), (8, t0 + 4, t0 + 40, 32, 34, "P"), (9, t0 - 60, t0 + 60, 32, 34, "C"), (7, t0 + 30, t0 + 30, 32, 34, "P")])
    for y in (2014, 2016):
        write(tmp_path / f"iem/TO_{y}.zip", [(1, t0 - 9000, t0 - 8900, 32, 34, "P")])
    c = A.overlay(d, way, [1.0], lambda y: C.files(tmp_path, y))
    L, one = [C.lead(c[k], A.points(d).t.to_numpy()).reshape(5, 2) for k in ("chain", "single")]
    assert L[:3, 0].tolist() == [20, 30, 40] and one[:3, 0].tolist() == [20, 6, 16]
    assert sorted(c["single"].event.unique()) == ["BMX7-2015", "BMX8-2015"] and (c["single"].sent[c["single"].event == "BMX8-2015"] == t0 + 4).all()


def test_december_says_no(tmp_path):
    n = 4000
    b = np.full(n, int((pd.Timestamp("2010-06-10 20:00") - C.EPOCH).total_seconds() // 60))
    b[1000:2000] = int((pd.Timestamp("2010-06-11 06:00") - C.EPOCH).total_seconds() // 60)
    b[2000:] = b[:2000] + 1826 * 1440
    t = pd.DataFrame(dict(b=b, lat=35.0, lon=-95.0))
    t["day"], t["year"] = (t.b - 720) // 1440, np.where(np.arange(n) < 2000, 2010, 2015)
    names = (C.EPOCH + pd.to_timedelta(t.day.unique(), unit="D")).strftime("%Y-%m-%d").tolist()
    l = np.where(np.arange(n) % 1000 < np.repeat([530, 540, 371, 383], 1000), 10, -1)
    want = {("2008 to 2011", h, q): v for h in ("first", "second") for q, v in (("day", 53.0), ("night", 54.0))} | {("2012 to 2018", h, q): v for h in ("first", "second") for q, v in (("day", 37.1), ("night", 38.3))}
    with pytest.MonkeyPatch.context() as m:
        m.setattr(C, "DECEMBER", want)
        assert C.old(t, l, dict(first=names, second=names), lambda *a: None)
        assert not C.old(t, np.where(np.arange(n) % 40 == 0, 10, l), dict(first=names, second=names), lambda *a: None)


def test_a_word_that_stands(monkeypatch):
    d, way = many()
    out, said = run(d, way, [(i, f"E{i}", -20, 40, 32, 34) for i in range(0, 400, 2) if i // 2 % 6], monkeypatch)
    assert out["bad"] == [] and "17.0 [" in said and "-> some\n" in said
    assert len(C.draws(d.block.to_numpy())[0]) == 300


def test_five_minutes_and_too_much_taken_off(monkeypatch):
    d, way = many(200)
    # sent 3 minutes before the tenth minute: 7 minutes after the start
    out, said = run(d, way, [(i, f"E{i}", 7, 40, 32, 34) for i in range(0, 200, 2)], monkeypatch)
    assert out["later"][0] == 100 and out["five"][0][0] == 0 and out["five"][1][0] == 100 and 0 < out["alone"][0] < 100
    hits = [(i, f"E{i}{k}", s - 5, s + 25, 32, 34) for i in range(0, 200, 2) for k, s in enumerate((-120, -60, 60, 120))]
    with pytest.raises(ValueError, match="only 200 are unwarned"):
        run(d, way, hits, monkeypatch)


def test_the_three_commands(tmp_path):
    """December, overlay and count one after the other on made-up yearly files, and the gate closing again."""
    here = os.path.dirname(os.path.abspath(A.__file__))
    code, F = tmp_path / "code", tmp_path / "data"
    code.mkdir(), (F / "iem").mkdir(parents=True), (F / "ref").mkdir()
    for f in ("count.py", "along.py", "tornadoes.py"):
        shutil.copy(f"{here}/{f}", code)
    rows, plan, half = [], [], dict(first=[], second=[])
    for (years, h, q), x in C.DECEMBER.items():
        k = list(C.DECEMBER).index((years, h, q))
        for i in range(100):
            day = pd.Timestamp(f"{years[:4]}-01-02") + pd.Timedelta(days=(k % 4) * 100 + i)
            half[h].append((day - pd.Timedelta(days=int(q == "night"))).strftime("%Y-%m-%d"))
            b = 1400 if q == "day" else 0
            v = piece(b, b + 20, 33.0, -88.0, 33.2, -88.0, (1, 1), length=13.8, ef="EF2")
            v.update(BEGIN_YEARMONTH=day.year * 100 + day.month, END_YEARMONTH=day.year * 100 + day.month, BEGIN_DAY=day.day, END_DAY=day.day, EVENT_ID=len(rows))
            rows.append(v), plan.append(i < round(x))
    r, t, p = made(*rows)
    tr = A.tracks(r)
    d, _ = A.places(t, tr)
    for name, v in dict(tornadoes=t, points=p, places=d, way=A.rest(d, tr)).items():
        v.to_pickle(F / f"{name}.pkl")
    pd.Series([1.0]).to_pickle(F / "line-off.pkl")
    for h in half:
        (F / f"ref/days-{h}.txt").write_text("\n".join(half[h]))

    def lay(before):
        for y in range(2008, 2023):
            m = np.flatnonzero((t.year == y) & np.array(plan)[t.id])
            write(F / f"iem/TO_{y}.zip", [(i + 1, t.b[i] - before, t.b[i] + 40, 32, 34, "P") for i in m] or [(1, int(t.b.min()) + (y - 2008) * 525600, int(t.b.min()) + (y - 2008) * 525600 + 1, 10, 11, "P")])

    def do(f, *a):
        x = subprocess.run([sys.executable, code / f, F, *a], capture_output=True, text=True)
        return x.returncode, x.stdout + x.stderr
    lay(5)
    assert "not before the reader's go" in do("count.py", "december")[1]
    (F / "go").write_text("")
    assert "with this very code" in do("along.py", "overlay")[1]
    ok, said = do("count.py", "december")
    assert ok == 0 and said.rstrip().endswith("PASSED") and "NOT" not in said, said
    assert do("along.py", "overlay")[0] == 0
    ok, said = do("along.py")
    assert ok == 0 and "THE NUMBER" in said and "800 tornadoes" in said, said
    with open(code / "along.py", "a") as f:
        f.write("# changed\n")
    assert "with this very code" in do("along.py")[1]
    shutil.copy(f"{here}/along.py", code)
    lay(4)  # one minute late: the old pass must not stay
    assert "NOT PASSED" in do("count.py", "december")[1]
    assert not (F / "december-passed").exists() and "with this very code" in do("along.py")[1]
