"""Is it the place at the end of a group, or only the distance to the next strong storm on the right? (ROUNDS.md)  python behind_end.py <measured> <pictures> <lists> <events>"""
import glob
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
from scipy import ndimage
from scipy.stats import norm, rankdata

import measure as M  # before gate: its folders hold an older judge.py
import gate as G  # isort: skip


def day(a):
    f, pics, lists = a
    m = pd.read_parquet(f).astype({"day": str})
    out = np.full((len(m), 4), np.nan)
    if len(m):
        L = pd.read_parquet(f"{lists}/{m.day.iloc[0]}.parquet")
        o = L[(L["rank"] < 3) & ~L.tvs & (L.SKNT > 0) & (L.RANGE <= 150) & (L.MAX_DBZ >= 40)].sort_values("t", kind="stable")
        ot, ola, olo = o.t.to_numpy(float), o.LAT.to_numpy(float), o.LON.to_numpy(float)
        sp, dr = o.SKNT.to_numpy(float) * 0.514444, np.radians(o.DRCT.to_numpy(float))
        ou, ov, P = -sp * np.sin(dr), -sp * np.cos(dr), M.Pictures(pics)
        for i, q in enumerate(m.itertuples()):
            now = q.k - M.CALC_S
            s = next((s for s in range(int(now // M.STEP), int(now // M.STEP) - 3, -1) if s in P.at and P.at[s][1] <= now), None)
            if s is None:
                continue
            a, b = np.searchsorted(ot, now - M.LIST_S - 900), np.searchsorted(ot, now - M.LIST_S, side="right")
            r = np.hypot(*M.km_to(ola[a:b], olo[a:b], q.lat, q.lon))
            near = np.flatnonzero((r <= 150) & (r > 10)) + a
            W = (np.median(ou[near]), np.median(ov[near])) if len(near) >= 5 else (0.0, 0.0)
            if np.hypot(*W) < 3:
                W = (q.east, q.north) if np.hypot(q.east, q.north) > 1 else (0.0, 1.0)
            w, dt = np.hypot(*W), P.at[s][0] - now
            g, f_, r = P.view(s, q.lat + q.north * dt / 1000 / M.KM, q.lon + q.east * dt / 1000 / (M.KM * np.cos(np.radians(q.lat))), W[0] / w, W[1] / w, 100)
            z = np.hypot(f_, r)
            c = (g >= M.CORE) & (z > 15) & (z <= 100)
            R, l = (c & (r > np.abs(f_))).sum(), (c & (-r > np.abs(f_))).sum()
            n, k = ndimage.label(g >= M.CORE, np.ones((3, 3)))
            big = np.bincount(n.ravel(), minlength=k + 1) >= M.SMALL
            big[0] = False
            u = big[n] & (r > np.abs(f_)) & (z > 15) & (z <= 100)
            out[i] = z[u].min() if u.any() else 100, np.log1p(R), np.log1p(l), (R - l) / (R + l + 25)
    return m.assign(**dict(zip(("near_right", "echo_right", "echo_left", "end2"), out.T)))


def z(v):
    x = norm.ppf((rankdata(v) - 0.5) / len(v))
    return (x - x.mean()) / x.std()


def fits(a):
    d, names = a
    X = np.c_[G.curve(d.second.clip(1e-4, 0.99).to_numpy(float)), *(z(d[c]) for c in names)]
    y, k = d.y.to_numpy(float), len(names)
    b = G.fit(X, y, np.ones(len(d)))
    s = np.array([G.fit(X, y, w, b)[-k:] for w in G.draws(d.block.to_numpy())])
    return "; ".join(f"{c} {np.exp(b[-k + i]):.2f} ({np.exp(np.quantile(s[:, i], 0.025)):.2f} to {np.exp(np.quantile(s[:, i], 0.975)):.2f})" for i, c in enumerate(names))


if __name__ == "__main__":
    folder, pics, lists, events = sys.argv[1:]
    with Pool(4) as p:
        d = pd.concat(p.map(day, [(f, pics, lists) for f in sorted(glob.glob(f"{folder}/*.parquet"))], chunksize=1), ignore_index=True)
        d = d[d.end.notna() & d.near_right.notna()].astype({"end": float})
        print("the same end as in the gate: correlation", round(d.end.corr(d.end2), 4), "| end and near_right:", round(d.end.corr(d.near_right, "spearman"), 2), "| nothing on the right:", round(float((d.near_right == 100).mean()), 2))
        d["block"] = [pd.Timestamp(x).toordinal() // 5 for x in d.day]
        d = G.truth(d, events)
        print(len(d), "rows")
        for r in p.map(fits, [(d, n) for n in (["end"], ["near_right"], ["end", "near_right"], ["echo_right", "echo_left"])], chunksize=1):
            print(r)
