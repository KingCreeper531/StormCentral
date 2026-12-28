"""
Idea 6's marks at 2.7 a day on the 140 choosing days, and what the lowest scan showed at each. No outcome is read.

  python marks_scans.py <folder with moments.parquet and jobs.json of second_rows.py> <out.parquet>
"""
import json
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import base as B

sys.path.append(f"{B.PATH1}/tools/tornado-look")
sys.path.append(f"{B.PATH1}/tools/tornado-look/v2")
RATE = 2.7


def marks():
    ds = sorted(open(f"{B.DATA}/chosen-140.txt").read().split())
    d = pd.read_parquet(f"{B.DATA}/newer-days-both.parquet", columns=["day", "storm", "known", "lat", "lon", "east", "north", "probtor10", "first", "second6"], filters=[("day", "in", ds)])
    d = d[d.second6 >= 0.02]
    d = B.J.at_tornado(d.assign(day=d.day.astype(str), t=d.known.astype("int64") / 1000.0, id=d.storm.astype(str), score=d.second6.astype(float), **{c: d[c].astype(float) for c in ("lat", "lon", "east", "north")}))
    Q = {k: B.J.table(g) for k, g in d.groupby("day")}
    inside = lambda k, t: (b := B.prepare.run.begins(k)) <= t < b + 86400
    begun = lambda h: [(k, i) for k, q in Q.items() for i in B.J.marks(q, h) if inside(k, q[0][i])]
    v = np.unique(d.score[d.score > 0.3])
    lo, hi = 0, len(v) - 1  # as gain.py: the lowest level with at most the asked number
    while hi - lo > 1:
        m = (lo + hi) // 2
        lo, hi = (m, hi) if len(begun(v[m])) > RATE * len(ds) else (lo, m)
    M = begun(v[hi])
    return ds, d, Q, M, v[hi]


def one(a):
    """The rotation nearest to the place, and what the other fields say within 2.5 km of its middle."""
    import level2 as L
    import look as K
    import radar

    key, az, km = a
    if key is None:
        return {}
    x0, y0 = km * np.sin(np.radians(az)), km * np.cos(np.radians(az))
    half = min(np.degrees(np.arctan2(30, max(km, 5))), 180)
    cuts = L.volume(radar.fetch(key)[0], az, half, want=("REF", "VEL", "SW", "ZDR", "RHO"), top=0.75)
    c = next((c for c in cuts if "VEL" in c), None)
    if c is None:
        return {}
    r = K.rotation(c, x0, y0, 7)
    if r is None:
        return dict(end=c["end"], vrot=0.0)
    r, (q, v, s) = r
    out = dict(end=c["end"], vrot=r["vrot"], shear=r["az"] * 1000, wide=r["wide"], area=r["area"], off=float(np.hypot(r["x"] - x0, r["y"] - y0)), x=r["x"], y=r["y"], cut=c["t"])
    near = lambda q: np.hypot(q.x - r["x"], q.y - r["y"]) <= 2.5
    if "SW" in c:
        out["sw"] = float(np.nanpercentile(np.where(near(q), q.other("SW"), np.nan), 90))
    p = next((p for p in cuts if "RHO" in p), None)
    if p is not None:
        w = K.Cut(p, "RHO", r["x"], r["y"])
        z = np.where(near(w) & (np.nan_to_num(w.other("REF"), nan=-99) >= 20), w.v, np.nan)
        out |= dict(cc=float(np.nanpercentile(z, 10)) if np.isfinite(z).sum() > 5 else np.nan, ref=float(np.nanmax(np.where(near(w), w.other("REF"), np.nan))))
    return out


if __name__ == "__main__":
    folder, out = sys.argv[1:]
    ds, d, Q, M, h = marks()
    print(f"level {h:.4f}, {len(M)} marks on {len(ds)} days")
    q = pd.DataFrame([dict(day=k, storm=int(Q[k][6][i]), t=Q[k][0][i], i=i, score=Q[k][5][i]) for k, i in M])
    m = pd.read_parquet(f"{folder}/moments.parquet").reset_index(names="n").drop_duplicates(["day", "storm", "t"])
    q = q.merge(m[["day", "storm", "t", "n", "scan0", "scan2", "site", "km"]], on=["day", "storm", "t"], how="left", validate="one_to_one")
    at = {(c[0], c[1]): (j["key"], c[2], c[3] / 1000) for j in json.load(open(f"{folder}/jobs.json")) for c in j["cells"]}
    ask = [at.get((n, k), (None, 0, 0)) for k in (0, 2) for n in q.n.fillna(-1).astype(int)]
    with Pool(4) as p:
        got = p.map(one, ask, 4)
    new, old = pd.DataFrame(got[: len(q)]), pd.DataFrame(got[len(q) :]).add_suffix("_12")
    q = pd.concat([q, new, old], axis=1)
    late = q.end + 55 > q.t
    print("without a scan", int(q.end.isna().sum()), "; scan came too late", int(late.sum()))
    q.to_parquet(out)
    print(q[["vrot", "shear", "wide", "area", "sw", "cc", "ref", "off"]].describe().round(2).to_string())
