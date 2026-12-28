"""
Try 1 (ROUNDS.md): "net-line" with the place among the storms (`end`) beside it.

  python count.py ends <tables> <lists> <pictures> <out>        `end` for every row of newer-days.parquet, one file a day; no tornado is read
  python count.py learn <tables> <ends> <out>                   old.parquet, again.parquet (net-line learned here) and new.parquet for gain.py, 280 days
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import measure as M


def before(tables, d, lists, pics):
    n = pd.read_parquet(f"{tables}/newer-days.parquet", columns=["day", "storm", "known", "lat", "lon", "east", "north"], filters=[("day", "==", d)])
    k = n.known.astype("int64").to_numpy() // 1000
    la, lo, u, v = (n[c].to_numpy(float) for c in ("lat", "lon", "east", "north"))
    L = pd.read_parquet(f"{lists}/{d}.parquet")
    o = L[(L["rank"] < 3) & ~L.tvs & (L.SKNT > 0) & (L.RANGE <= 150) & (L.MAX_DBZ >= 40)].sort_values("t", kind="stable")
    ot, ola, olo = o.t.to_numpy(float), o.LAT.to_numpy(float), o.LON.to_numpy(float)
    sp, dr = o.SKNT.to_numpy(float) * 0.514444, np.radians(o.DRCT.to_numpy(float))
    ou, ov = -sp * np.sin(dr), -sp * np.cos(dr)
    P, x = M.Pictures(pics), np.full(len(n), np.nan)
    for i in np.argsort(k, kind="stable"):
        now = k[i] - M.CALC_S
        s = next((s for s in range(int(now // M.STEP), int(now // M.STEP) - 4, -1) if s in P.at and P.at[s][1] <= now), None)
        if s is None:
            continue
        a, b = np.searchsorted(ot, now - M.LIST_S - 900), np.searchsorted(ot, now - M.LIST_S, side="right")
        r = np.hypot(*M.km_to(ola[a:b], olo[a:b], la[i], lo[i]))
        near = np.flatnonzero((r <= 150) & (r > 10)) + a
        W = (np.median(ou[near]), np.median(ov[near])) if len(near) >= 5 else (0.0, 0.0)
        if np.hypot(*W) < 3:
            W = (u[i], v[i]) if np.hypot(u[i], v[i]) > 1 else (0.0, 1.0)
        w = np.hypot(*W)
        dt = P.at[s][0] - now
        g, f, r = P.view(s, la[i] + v[i] * dt / 1000 / M.KM, lo[i] + u[i] * dt / 1000 / (M.KM * np.cos(np.radians(la[i]))), W[0] / w, W[1] / w, 100)
        z = np.hypot(f, r)
        c = (g >= M.CORE) & (z > 15) & (z <= 100)
        a, b = (c & (r > np.abs(f))).sum(), (c & (-r > np.abs(f))).sum()
        x[i] = (a - b) / (a + b + 25)
    return n[["day", "storm", "known"]].astype({"day": str}).assign(end=x)


def one(a):
    *b, out = a
    f = f"{out}/{b[1]}.parquet"
    if not os.path.exists(f):
        before(*b).to_parquet(f + ".part")
        os.rename(f + ".part", f)
    return b[1]


def learn(tables, ends, out):
    import train as T

    n = pd.read_parquet(f"{tables}/newer-days.parquet").astype({"day": str})
    x = pd.read_parquet(f"{tables}/newer-days-extra.parquet").astype({"day": str})
    days = open(f"{tables}/newer-days.txt").read().split()
    key = ["day", "storm", "known"]
    if not (n[key].reset_index(drop=True) == x[key].reset_index(drop=True)).all().all():
        raise SystemExit("the tables don't fit together")
    # Row by row, not by key: 71 rows share storm and minute with another one (two cells of one storm).
    n = n.reset_index(drop=True)
    n["end"] = np.nan
    for d, k in n.groupby("day").indices.items():
        e = pd.read_parquet(f"{ends}/{d}.parquet")
        if not (n.loc[k, key].reset_index(drop=True) == e[key]).all().all():
            raise SystemExit(f"{d}: the ends don't fit the table")
        n.loc[k, "end"] = e.end.to_numpy()
    p = n["first"].to_numpy(float).clip(1e-5, 1 - 1e-5)
    X = np.stack([np.log(p / (1 - p)), np.nan_to_num(n.probtor10.to_numpy(float)), n.net, x.n_wide, x.n_chip, n.net_max30, n.net_mean30, n.end], 1).astype(np.float32)
    y, day = n.right.to_numpy(), n.day.to_numpy()
    learn_from = {f: np.isin(day, [d for d in days if T.apart(d, f)]) for f in range(5)}
    fold = n.day.map({d: T.fold(d) for d in days}).to_numpy()
    print("missing end:", round(float(np.isnan(X[:, -1]).mean()), 4))
    for name, c in (("again", 7), ("new", 8)):
        v = np.zeros(len(n))
        for f in range(5):
            m = T.Line(X[learn_from[f], :c], y[learn_from[f]], c=1.0)
            v[fold == f] = m.predict(X[fold == f, :c])
            print(name, f, m.lr.coef_[0].round(3))
        n[name] = v
    off = np.abs(n.again - n.second)
    print("learned again against the published second: largest difference", round(float(off.max()), 4), "99.9 of 100 below", round(float(off.quantile(0.999)), 4))
    count = sorted(set(days) - set(open(f"{tables}/chosen-140.txt").read().split()))
    open(f"{out}/count.txt", "w").write("\n".join(count) + "\n")
    q = n[n.day.isin(count)]
    b = q.day.map(lambda d: pd.Timestamp(d + "T12:00").timestamp())
    t = q.known.astype("int64") // 1000
    q, t = q[(t >= b - 2700) & (t <= b + 86400 + 1800)], t[(t >= b - 2700) & (t <= b + 86400 + 1800)]
    for name, c in (("old", "second"), ("again", "again"), ("new", "new")):
        r = pd.DataFrame({"day": q.day, "t": t.astype(float), "lat": q.lat.astype(float), "lon": q.lon.astype(float), "east": q.east.astype(float), "north": q.north.astype(float), "score": q[c].astype(float), "id": q.storm.astype(str)})
        r.to_parquet(f"{out}/{name}.parquet")


if __name__ == "__main__":
    if sys.argv[1] == "ends":
        tables, lists, pics, out = sys.argv[2:6]
        os.makedirs(out, exist_ok=True)
        with Pool(4) as p:
            for d in p.imap_unordered(one, [(tables, d, lists, pics, out) for d in open(f"{tables}/newer-days.txt").read().split()]):
                print(d, flush=True)
    else:
        os.makedirs(sys.argv[4], exist_ok=True)
        learn(*sys.argv[2:5])
