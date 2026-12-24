"""Made-up rows in the paths' shape:  python test_together.py <work>   (work needs only prepare.py's events and warnings)"""
import sys
import tempfile

import numpy as np
import pandas as pd

import rows
import count as C
import join


def row(t, lat, lon, score, name, east=0.0, north=0.0, day="2024-05-20"):
    return {"day": day, "t": t, "lat": lat, "lon": lon, "east": east, "north": north, "score": score, "id": name}


def test_beside():
    a = pd.DataFrame([row(1000, 35, -97, 0.1, "x"), row(1000, 40, -97, 0.1, "y"), row(100, 35, -97, 0.1, "z")])
    b = pd.DataFrame([
        row(500, 35, -97, 0.9, "k"), row(900, 35, -97.01, 0.3, "k"),  # its last word counts, not its highest
        row(1001, 35, -97, 0.99, "later"),  # not known yet
        row(300, 35, -97, 0.95, "old"),  # too old
        row(900, 35, -97.05, 0.2, "low"),
    ])  # fmt: skip
    v = rows.beside(a, b, ["score"])
    assert v[0, 0] == 0.3 and abs(v[0, 2] - 100 / 60) < 1e-9, v
    assert np.isnan(v[1]).all() and np.isnan(v[2]).all()
    # Moved on: 9 km west 600 s ago at 15 m/s east is here now.
    b = pd.DataFrame([row(400, 35, -97 - 9 / (111.195 * np.cos(np.radians(35))) , 0.5, "m", east=15.0)])
    assert rows.beside(a, b, ["score"], old=700)[0, 1] < 0.1


def test_closed():
    shut = sorted(rows.closed())[0]
    q = pd.DataFrame([row(0, 35, -97, 0.5, "", day=d) for d in (shut, "2026-02-01", "2023-05-03", "2024-05-20")])
    with tempfile.NamedTemporaryFile(suffix=".parquet") as f:
        q.to_parquet(f.name)
        assert set(rows.load(f.name).day) <= {"2024-05-20"}


def test_join(work):
    """Two made-up paths that each know half of the tornadoes: the line must beat both; from noise alone it must learn nothing."""
    truth, r = C.Truth(work), np.random.default_rng(1)
    days = [d for d in rows.allowed(rows.listed("tornado-proof/free-days.txt")) if d[:7] in ("2024-05", "2024-07")]
    lists = ([], [])
    for d in days:
        b = C.J.prepare.run.begins(d)
        for k in range(60):
            t, la, lo = b + r.integers(3600, 80000), r.uniform(30, 45), r.uniform(-100, -80)
            for p in lists:
                p.append(row(t + r.integers(0, 60), la, lo, r.beta(1.5, 5), f"n{k}", day=d))
        for x in truth.near(d)[0]:
            if x["day"] == d:
                for p in lists:
                    good = r.random() < 0.4
                    p.append(row(x["t0"] - 600 + r.integers(0, 60), x["lat"], x["lon"], r.beta(4, 6) if good else r.beta(1.5, 5), "s" + str(x["id"]), day=d))
    one, two = map(pd.DataFrame, lists)
    q = join.table(one, two, truth, days)
    w = dict.fromkeys(days, 1.0)
    res = {k: C.Counted(truth, days, v) for k, v in join.ways(q, w).items()}
    t = C.compare(res, w, (2.7,), "two").set_index("list")
    print(C.shown(t.reset_index()))
    assert t.right["line"] > max(t.right["one"], t.right["two"]) + 3
    with tempfile.TemporaryDirectory() as f:
        one.to_parquet(f"{f}/one.parquet"), two.to_parquet(f"{f}/two.parquet")
        open(f"{f}/days.txt", "w").write("\n".join(days))
        join.main(work, f"{f}/days.txt", f"{f}/out", f"{f}/one.parquet", f"{f}/two.parquet")
    x = q.assign(one=r.permutation(q.one), two=r.permutation(q.two))
    p, _ = join.folds(x, w, ["one", "two"], join.Line)
    assert abs(np.corrcoef(p, x.y)[0, 1]) < 0.1


if __name__ == "__main__":
    test_beside()
    test_closed()
    test_join(sys.argv[1])
    print("all fine")
