"""
What really happened at the wrong marks:  python wrong.py <work> <scores.parquet> <warnings> [marks a day] [out.parquet]

The kinds are those of tornado-ahead (WRONG-MARKS.md there), so the two maps can be laid side by side; each wrong mark goes
into the first one that fits. Then: which numbers of the table differ between right marks and those with nothing near.
A map only: warnings are used for sorting, never as an input. Days count once each, without weights.
"""
import os
import sys

import numpy as np
import pandas as pd
import shapely

import rounds as C

sys.modules.pop("judge")  # two modules have this name: rounds has the common one now, learn needs the other
import learn as L  # noqa: E402
from truth import km, moved  # noqa: E402

sys.path.insert(0, os.path.join(L.HERE, "../tornado-proof"))
import prepare  # noqa: E402

KINDS = ("right", "wrong neighbour", "just outside (10 to 20 km)", "just too early (30 to 60 min)", "tornado before", "nothing near, warned", "nothing near, not warned")


def main(work, file, warnings, goal=2.7, out=None):
    q = pd.read_parquet(file)
    w = pd.read_json(file.replace(".parquet", ".days.json"), typ="series", convert_axes=False).sort_index()
    q, war = C.cut(q, len(w)), prepare.warnings(os.path.dirname(os.path.abspath(warnings)))
    every, by, none = C.places.O.tornadoes(work), dict(tuple(q.groupby("day"))), q[:0]
    grid = np.quantile(q.score, np.linspace(0.2, 0.998, 80))
    n = np.stack([C.counted((d, by.get(d, none), grid, []))[0] for d in w.index], 1).sum(1) / len(w)
    h = float(np.interp(-goal, -n, grid))
    rows = []
    for d in w.index:
        g, b = by.get(d, none), C.places.O.begins(d)
        x, t = C.J.table(g), [a for a in every if abs(a["t0"] - b - 43200) < 54000]
        p = C.J.path(t)
        # J.table may have sorted the rows: find each mark's row again by its time and place
        row = {(round(a), round(e, 3), round(f, 3)): r for a, e, f, r in zip(g.t, g.lat, g.lon, g.row)}
        for i in C.J.marks(x, h):
            when, la, lo, u, v = (float(x[k][i]) for k in range(5))
            if not b <= when < b + 86400:
                continue
            at = lambda s: moved(la, lo, u * s / 1000, v * s / 1000)
            kind = 0 if C.J.right(x, i, p) else None
            if kind is None:
                off = lambda a: float(km(*at(a["t0"] - when), a["lat"], a["lon"]))
                now = [a for a in t if -300 <= a["t0"] - when <= 1800]
                near = [a for a in now if 10 < off(a) <= 40]
                here = g[(abs(g.t - when) <= 300) & (km(g.lat.to_numpy(), g.lon.to_numpy(), la, lo) > 5)]
                other = False
                for a in near:
                    s = (a["t0"] - here.t.to_numpy()) / 1000
                    y = moved(here.lat.to_numpy(), here.lon.to_numpy(), here.east.to_numpy() * s, here.north.to_numpy() * s) if len(here) else None
                    other |= y is not None and bool((km(*y, a["lat"], a["lon"]) <= 10).any())
                past = [a for a in t if a["t0"] < when - 300 and a["t0"] > when - 7200]
                kind = 1 if other else 2 if any(off(a) <= 20 for a in now) else 3 if any(1800 < a["t0"] - when <= 3600 and off(a) <= 10 for a in t) else 4 if any(km(*at(a["t0"] - when), a["lat"], a["lon"]) <= 10 or a["t0"] > when - 3600 and km(la, lo, a["lat"], a["lon"]) <= 10 for a in past) else None
            warned = any(k["t0"] < when + 1800 and k["t1"] > when - 300 and any(shapely.contains_xy(k["area"], c[1], c[0]) for c in (at(-300), at(0), at(600), at(1200), at(1800))) for k in war if k["t0"] < when + 1800 and k["t1"] > when - 300)
            already = any(k["t0"] <= when < k["t1"] and shapely.contains_xy(k["area"], lo, la) for k in war)
            rows.append((d, row[(round(when), round(la, 3), round(lo, 3))], when, la, lo, kind if kind is not None else 5 if warned else 6, warned, already))
    m = pd.DataFrame(rows, columns=["day", "row", "t", "lat", "lon", "kind", "warned", "already"])
    print(f"{len(w)} days, level {h:.3f}, {len(m)} marks")
    draws = np.c_[np.ones(len(w)), C.J.draws(list(w.index))]
    for k, name in enumerate(KINDS):
        c = m[m.kind == k].groupby("day").size().reindex(w.index, fill_value=0).to_numpy() @ draws
        print(f"  {name:32s} {int(c[0]):4d}  [{np.percentile(c[1:], 5):.0f} to {np.percentile(c[1:], 95):.0f}]  on {m[m.kind == k].day.nunique()} days, biggest {m[m.kind == k].day.value_counts().max()}")
    for name, k in (("a warning in effect at the mark", m.already), ("warned later, or earlier", m.warned & ~m.already), ("never warned", ~m.warned & ~m.already)):
        print(f"  {name:32s} {int(k.sum()):4d}, right {int((m.kind[k] == 0).sum())}")
    parts = []
    for d, g in m.groupby("day"):
        t = L.load(f"{work}/tables", d, None).to_pandas()
        parts.append(g.merge(t.assign(row=t._row), on="row"))
    m = pd.concat(parts, ignore_index=True)
    a = L.view(*(m[c].to_numpy(float) for c in ("_lat", "_lon", "_east", "_north")))
    m = m.assign(**a)
    if out:
        m.to_parquet(out)
    pairs(m, w)


def pairs(m, w):
    """In how many of 100 pairs a number is higher at the right mark, with the 99% range over blocks of days."""
    from scipy.stats import rankdata

    names = [c for c in m.columns if c[0] != "_" and c not in ("day", "row", "t", "lat_x", "lon_x", "kind", "warned", "already")]
    names = [c for c in names if pd.api.types.is_numeric_dtype(m[c])]
    draws = C.J.draws(list(w.index))[:, :1000]
    where = pd.Series(range(len(w)), index=w.index)
    for name, bad in (("nothing near, not warned", [6]), ("nothing near, warned", [5]), ("tornado before", [4])):
        res = []
        for c in names:
            r, f = m[(m.kind == 0) & m[c].notna()], m[m.kind.isin(bad) & m[c].notna()]
            if len(r) < 20 or len(f) < 20:
                continue
            win = (r[c].to_numpy(float)[:, None] > f[c].to_numpy(float)[None]) + 0.5 * (r[c].to_numpy(float)[:, None] == f[c].to_numpy(float)[None])
            A, B = draws[where[r.day]], draws[where[f.day]]
            v = np.einsum("ik,ij,jk->k", A, win, B, optimize=True) / np.maximum(A.sum(0) * B.sum(0), 1e-9)
            res.append((abs(win.mean() - 0.5), c, 100 * win.mean(), *np.percentile(100 * v, [0.5, 99.5])))
        print(f"\nright marks against '{name}' ({int(m.kind.isin(bad).sum())}): of 100 pairs, higher at the right mark; {len(res)} numbers")
        for _, c, v, lo, hi in sorted(res, reverse=True)[:22]:
            print(f"  {c:16s} {v:4.0f}  [{lo:.0f} to {hi:.0f}]{'' if lo > 50 or hi < 50 else '   not clear'}")


if __name__ == "__main__":
    main(*sys.argv[1:4], *(float(x) for x in sys.argv[4:5]), *sys.argv[5:6])
