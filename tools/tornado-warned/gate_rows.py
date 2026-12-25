"""
The gate's rows (PLAN.md): the join's line on its 232 days. The scans are read without the truth; that lies in a file of its own.

  python gate_rows.py <line.parquet> <days.txt> <out folder>      truth.parquet, moments.parquet, jobs.json; a/moments.parquet, a/jobs.json for the old network A
"""
import json
import os
import sys

import numpy as np
import pandas as pd

import moments as M
import base as B

SLOT = 600


def rows(line, days):
    d = pd.read_parquet(line).reset_index(drop=True)
    d["day"] = d.day.astype(str)
    assert set(d.day) <= set(days) and min(days) >= "2023" and max(days) < "2026"
    d = d.rename(columns={"score": "line"}).drop(columns=[c for c in d if c.startswith("__")])
    for c in ("lat", "lon", "east", "north"):
        d[c] = d[c].astype(float)
    d = B.labelled(d.drop_duplicates(["day", "t", "lat", "lon"]).sort_values(["day", "id", "t"], kind="stable"))
    # The 48 storms two people looked at (tornado-early, eyes/list.csv): everything within 60 km and an hour of them stays out,
    # and every tornado that belongs to one of those rows, wherever else it shows.
    e = pd.read_csv(os.path.join(os.path.dirname(os.path.abspath(__file__)), "eyes-48.csv"))
    seen = np.zeros(len(d), bool)
    for x, end in zip(e.itertuples(), (pd.to_datetime(e.scans_to_utc) - pd.Timestamp(0)) / pd.Timedelta("1s")):
        a = d.t.to_numpy() - end
        dy = (d.lat - x.lat) * 111.195 - x.moves_north_ms * a / 1000
        dx = (d.lon - x.lon) * 111.195 * np.cos(np.radians(x.lat)) - x.moves_east_ms * a / 1000
        seen |= ((np.abs(a) <= 3600) & (np.hypot(dx, dy) <= 60)).to_numpy()
    gone = set(d.who[seen]) - {""}
    seen |= d.who.isin(gone).to_numpy()
    print("left out for the 48 storms:", int(seen.sum()), "rows,", len(gone), "tornadoes")
    d = d[~seen].reset_index(drop=True)
    # A warning in effect at the place at that moment, tornado or not.
    import glob

    import shapely
    import truth

    war = truth.warnings(sorted(glob.glob(f"{B.WORK}/warn/*.zip")))
    on, o, p = np.zeros(len(d), bool), np.argsort(d.t.to_numpy()), shapely.points(d.lon, d.lat)
    t = d.t.to_numpy()[o]
    for w in war:
        i = o[np.searchsorted(t, w["t0"]) : np.searchsorted(t, w["t1"])]
        on[i] |= shapely.contains(w["area"], p[i])
    d["warned"] = on
    # One row a storm and ten minutes, by lot; the kinds apart, so that a left-out row doesn't take the place of a yes.
    d = d.iloc[np.random.default_rng(0).permutation(len(d))].assign(slot=lambda q: q.t // SLOT, kind=lambda q: q.y)
    return d.drop_duplicates(["day", "id", "slot", "kind"]).drop(columns=["slot", "kind"]).sort_values(["day", "id", "t"], ignore_index=True)


if __name__ == "__main__":
    line, days, out = sys.argv[1:]
    d = rows(line, open(days).read().split())
    print(len(d), "rows", d.y.value_counts().to_dict())
    for h in (0.2, 0.25):
        q = d[(d.line >= h) & (d.y == 1)]
        print(f"from {h}: yes {len(q)}, tornadoes {q.who.nunique()} on {q.day.nunique()} days, unwarned yes {int((~q.warned).sum())} ({q[~q.warned].who.nunique()} tornadoes); no {int(((d.line >= h) & (d.y == 0)).sum())}, unwarned {int(((d.line >= h) & (d.y == 0) & ~d.warned).sum())}")
    os.makedirs(out + "/a", exist_ok=True)
    d[["day", "id", "t", "y", "who", "ahead", "warned"]].to_parquet(f"{out}/truth.parquet")
    m = d[["day", "id", "t", "lat", "lon", "east", "north", "line"]].copy()
    if "--no-lists" in os.environ.get("GATE", ""):
        sys.exit()
    v, jobs = M.volumes(m)
    v.to_parquet(f"{out}/moments.parquet")
    json.dump(jobs, open(f"{out}/jobs.json", "w"))
    print("with four volumes", int(v.four.sum()), ";", len(jobs), "volumes")
    import pick

    # Rows of path 2 have no first chance. All get the one with the same rank a day among path 1's rows as the line has here.
    old = np.sort(B.pd.read_parquet(f"{B.DATA}/older-days.parquet", columns=["first"])["first"].to_numpy(float))[::-1]
    here = np.sort(pd.read_parquet(line).score.to_numpy())
    rank = (len(here) - np.searchsorted(here, m.line)) / len(open(days).read().split())
    first = old[np.minimum((rank * len(open(f"{B.DATA}/older-days.txt").read().split())).astype(int), len(old) - 1)]
    print("the line's 0.25, 0.5, 0.7 is a first chance of", [round(float(first[(m.line - v).abs().argmin()]), 3) for v in (0.25, 0.5, 0.7)])
    a, jobs = pick.scans(m.assign(first=first), f"{out}/a")
    print("A:", int((a.scan0 >= 0).sum()), "with a scan;", len(jobs), "scans")
