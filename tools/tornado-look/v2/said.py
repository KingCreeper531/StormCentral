"""
What ProbTor, TVS and the warnings said, for the common judge (../../tornado-proof), from the small tables that are already here
instead of downloading everything again. The same rules as its prepare.py; `check` compares the two.

  python said.py <work folder> <list of days> [processes]        → <work>/said/<day>.parquet and .json
  python said.py check <work folder> <other work folder> <day>…  the other one filled by prepare.py
"""
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import chains
import objects as O

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tornado-proof"))
import prepare  # noqa: E402
from storms import Storm, link  # noqa: E402
from truth import moved  # noqa: E402


def build(a):
    import shapely

    work, day, war = a
    o = f"{work}/said/{day}"
    if prepare.made(work, day):
        return day
    if not all(os.path.exists(f) for f in (f"{work}/lists/{day}.parquet", f"{work}/ps/{day}.parquet", f"{work}/ps/{O.dt.date.fromisoformat(day) + O.dt.timedelta(1)}.parquet")):
        return None
    D, b = O.Day(f"{work}/ps", day), O.begins(day)
    lo, hi = b - 2700, b + 86400 + 900
    e = chains.eligible(pd.read_parquet(f"{work}/lists/{day}.parquet"), 5)
    parts, st = [], {}
    if len(e):
        e = link(e)
        e = e[(e.t >= lo) & (e.t <= hi)]
        st = {f"{day}/{k}": Storm(g) for k, g in e.groupby("storm")}
        x = e[e.tvs]
        la, lon = moved(x.lat, x.lon, x.u * prepare.LIST_S, x.v * prepare.LIST_S)
        parts.append(pd.DataFrame({"source": "tvs", "t": x.t + prepare.LIST_S, "lat": la, "lon": lon, "east": 1000 * x.u, "north": 1000 * x.v, "score": 1.0, "id": [f"{day}/{s}" for s in x.storm]}))
    rows = []
    for w in war:
        for k, s in st.items():
            t = np.arange(max(w["t0"], s.begin), min(w["t1"], s.end) + 1, 60)
            if len(t):
                la, lon = s.place(t)
                if shapely.contains_xy(w["area"], lon, la).any():
                    rows.append(("warnings", w["t0"], *prepare.at(s, w["t0"]), 1.0, f"{w['id']} {k}"))
    d = D.d
    if len(D.track):
        k = np.flatnonzero((d["t"] >= lo) & (d["t"] <= hi) & (np.nan_to_num(d["ptor"]) >= prepare.LOWEST))
        east, north = np.nan_to_num(d["east"][k].astype(float)), -np.nan_to_num(d["south"][k].astype(float))
        wild = (np.abs(east) > 80) | (np.abs(north) > 80)
        east[wild] = north[wild] = 0
        parts.append(pd.DataFrame({"source": "probtor", "t": d["up"][k], "lat": d["lat"][k], "lon": d["lon"][k], "east": east, "north": north, "score": d["ptor"][k].astype(float), "id": d["id"][k].astype(str)}))
        files = np.array([(f[0], f[1]) for f in D.files if lo <= f[0] <= hi], float).reshape(-1, 2)
        # A listed storm counts only from when its scan could be read, at its last known cell moved on (prepare.as_listed).
        who, when, up, la, lon, cell = [], [], [], [], [], []
        for n, g in e.groupby("storm"):
            g = g.sort_values("t", kind="stable")
            t = g.t.to_numpy(float)
            i = np.searchsorted(t + prepare.LIST_S, files[:, 1], side="right") - 1
            j = np.flatnonzero((i >= 0) & (files[:, 1] - (t[np.maximum(i, 0)] + prepare.LIST_S) <= prepare.LISTED_S))
            i = i[j]
            c = np.stack([g[x].to_numpy(float)[i] for x in ("t", "lat", "lon", "u", "v")], 1).reshape(-1, 5)
            d1 = files[j, 0] - c[:, 0]
            y, z = moved(c[:, 1], c[:, 2], c[:, 3] * d1, c[:, 4] * d1)
            who += [f"{day}/{n}"] * len(j)
            when.append(files[j, 0]), up.append(files[j, 1]), la.append(y), lon.append(z), cell.append(c)
        if who:
            when, up, la, lon, cell = map(np.concatenate, (when, up, la, lon, cell))
            A, B, _ = chains.outlines_near(D, when, la, lon)
            p = np.zeros(len(who))
            np.maximum.at(p, A, np.nan_to_num(d["ptor"][B]))
            for i in np.flatnonzero(p >= prepare.LOWEST):
                t, y, z, u, v = cell[i]
                rows.append(("probtor_listed", up[i], *moved(y, z, u * (up[i] - t), v * (up[i] - t)), 1000 * u, 1000 * v, p[i], who[i]))
    q = pd.concat([pd.DataFrame(rows, columns=prepare.COLUMNS), *parts], ignore_index=True)
    q.to_parquet(o + ".part")
    json.dump({"version": prepare.VERSION, "probsevere_there": D.there, "broken": 0, "listed_storms": len(st)}, open(o + ".json", "w"))
    os.rename(o + ".part", o + ".parquet")
    return day


def check(a, b, days):
    for d in days:
        x, y = (pd.read_parquet(f"{w}/said/{d}.parquet") for w in (a, b))
        for s in ("probtor", "probtor_listed", "tvs", "warnings"):
            u, v = (z[z.source == s].astype({"id": str}).sort_values(["t", "id"]).reset_index(drop=True) for z in (x, y))
            text = f"{d} {s}: {len(u)} and {len(v)} rows"
            if len(u) == len(v) and len(u):
                text += ", largest difference " + ", ".join(f"{c} {np.abs(u[c].astype(float) - v[c].astype(float)).max():.3f}" for c in ("t", "lat", "lon", "east", "north", "score"))
            print(text)


if __name__ == "__main__":
    if sys.argv[1] == "check":
        check(sys.argv[2], sys.argv[3], sys.argv[4:])
    else:
        work, days = sys.argv[1], open(sys.argv[2]).read().split()
        os.makedirs(f"{work}/said", exist_ok=True)
        war = prepare.warnings(work)
        near = lambda d: [w for w in war if w["t1"] > O.begins(d) - 2700 and w["t0"] < O.begins(d) + 87300]
        with Pool(int(sys.argv[3]) if len(sys.argv) > 3 else 3) as p:
            r = p.map(build, [(work, d, near(d)) for d in days], chunksize=2)
        print(sum(x is not None for x in r), "of", len(days), "days")
