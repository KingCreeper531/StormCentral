"""Sorts idea 6's wrong marks by what really happened (WRONG-MARKS.md).  python wrong_marks.py <marks.parquet> <scores.parquet of A>"""
import sys

import numpy as np
import pandas as pd
import shapely

import base as B
import marks_scans as W

J = B.J
KINDS = ("wrong neighbour", "just outside in place", "just too early", "tornado before", "nothing near, warned", "nothing near, not warned")
ds, d, Q, M, h = W.marks()
m = pd.read_parquet(sys.argv[1])
assert [(a.day, a.i) for a in m.itertuples()] == M
tor, war = B.prepare.tornadoes(B.WORK), B.prepare.warnings(B.WORK)
near, warn, P = {}, {}, {}
for k in ds:
    b = B.prepare.run.begins(k)
    near[k] = [q for q in tor if q["t1"] > b - 10800 and q["t0"] < b + 93600]
    warn[k] = [w for w in war if w["t1"] > b - 7200 and w["t0"] < b + 93600]
    P[k] = J.path(near[k])


def off(k, t, lat, lon, e, n, lo, hi):
    """Every tornado minute between t+lo and t+hi: seconds from t, km from the moved place, which tornado."""
    pt, pla, plo, pid = P[k]
    a, b = np.searchsorted(pt, t + lo), np.searchsorted(pt, t + hi, side="right")
    s = pt[a:b] - t
    return s, np.hypot((plo[a:b] - lon) * J.KM * np.cos(np.radians(lat)) - e * s / 1000, (pla[a:b] - lat) * J.KM - n * s / 1000), pid[a:b]


def look(k, i):
    q = Q[k]
    at = [x[i] for x in q[:5]]
    t, lat, lon, e, n = at
    out = dict(right=bool(J.right(q, i, P[k])))
    s, r, w = off(k, *at, -J.BEFORE, J.AFTER)
    out["nearest"] = r.min() if len(r) else np.inf
    # Another storm that was there at the time (its newest row of the last 10 minutes) with that tornado within 10 km.
    now = {}
    for j in np.flatnonzero((q[0] <= t) & (q[0] > t - 600)):
        if q[6][j] != q[6][i]:
            now[q[6][j]] = j
    away = {x for x in set(w[(r > 10) & (r <= 40)].tolist())}
    out["neighbour"] = any(set(J.right([[x] for x in (q[0][j], *[q[c][j] for c in range(1, 5)])], 0, P[k])) & away for j in now.values())
    out["place"] = bool(((r > 10) & (r <= 20)).any())
    s, r, w = off(k, *at, -7200, 5400)
    begins = {x: near[k][x]["t0"] - t for x in set(w[r <= 10].tolist())}
    out["later"] = any(J.AFTER < v <= 3600 for v in begins.values())
    out["before"] = bool(((r <= 10) & (s < -J.BEFORE) & (s >= -3600)).any())
    if not out["before"]:
        for j in np.flatnonzero((q[0] < t) & (q[0] >= t - 7200)):
            if q[6][j] == q[6][i]:
                s, r, w = off(k, *[x[j] for x in q[:5]], -60, 60)
                if (r <= 10).any():
                    out["before"] = True
                    break
    out["warned"] = False
    for v in warn[k]:
        a, b = max(v["t0"], t - J.BEFORE), min(v["t1"], t + J.AFTER)
        if a < b:
            s = np.arange(a, b + 1, 60) - t
            if shapely.contains_xy(v["area"], lon + e * s / 1000 / (J.KM * np.cos(np.radians(lat))), lat + n * s / 1000 / J.KM).any():
                out["warned"] = True
                break
    out["around"] = len({q[6][j] for j in now.values() if q[5][j] > h / 2 and np.hypot((q[1][j] - lat) * J.KM, (q[2][j] - lon) * J.KM * np.cos(np.radians(lat))) < 40})
    return out


m = pd.concat([m, pd.DataFrame([look(k, i) for k, i in M])], axis=1)
m["kind"] = np.select([m.right, m.neighbour, m.place, m.later, m.before, m.warned], ["right", *KINDS[:5]], KINDS[5])
key = ["day", "storm", "t"]
x = pd.read_parquet(f"{B.DATA}/newer-days-both.parquet", columns=["day", "storm", "known", "probtor10"], filters=[("day", "in", ds)])
y = pd.read_parquet(f"{B.DATA}/newer-days.parquet", columns=["day", "storm", "known", "net_place", "vrot_place"], filters=[("day", "in", ds)])
for z in (x, y):
    z = z.assign(day=z.day.astype(str), t=z.known.astype("int64") / 1000.0).drop(columns="known").drop_duplicates(key)
    m = m.merge(z, on=key, how="left", validate="one_to_one")
m = m.merge(pd.read_parquet(sys.argv[2], columns=[*key, "A"]).drop_duplicates(key), on=key, how="left", validate="one_to_one")
# No fitted middle, or a velocity that can't be unfolded: path 1's own measurement of the same minutes stands in for sorting.
bad = ~(m.vrot > 0)
m["v"] = np.where(bad, m.vrot_place, m.vrot)
print(f"{len(m)} marks, right {m.right.sum()}, wrong {(~m.right).sum()}; rotation from path 1's table instead of the scan: {bad.sum()}, unknown {m.v.isna().sum()}")
m["turn"] = np.select([m.v >= 20, m.v >= 10], ["strong", "middling"], "none")
block = np.array([__import__("datetime").date.fromisoformat(k).toordinal() for k in ds])
at = {k: i for i, k in enumerate(ds)}
draws = J.draws(ds) if (setattr(J, "DRAWS", 10000) or True) else None


def span(mask):
    c = np.bincount(m.day[mask].map(at), minlength=len(ds)).astype(float)
    v = np.percentile(c @ draws, [0.5, 5, 95, 99.5])
    return f"{int(c.sum()):4d}   90% {v[1]:.0f} to {v[2]:.0f}   99% {v[0]:.0f} to {v[3]:.0f}   days {int((c > 0).sum())}"


print("\nSORTED, each wrong mark once")
for k in KINDS:
    print(f"  {k:26s}{span(m.kind == k)}")
    if k.startswith("nothing"):
        for g in ("strong", "middling", "none"):
            print(f"      rotation {g:13s}  {span((m.kind == k) & (m.turn == g))}")
print("\nEVERY SIGN, whatever the kind: of the wrong marks | of the right marks")
wrong = ~m.right
for n, c in (("tornado in time, another storm's", m.neighbour), ("tornado in time, 10 to 20 km off", m.place), ("tornado within 10 km, 30 to 60 min on", m.later), ("tornado before", m.before), ("warned", m.warned), ("strong rotation", m.turn == "strong"), ("no rotation", m.turn == "none"), ("radar farther than 100 km", m.km > 100)):
    print(f"  {n:38s} {(c & wrong).sum():4d} of {wrong.sum()} | {(c & m.right).sum():4d} of {m.right.sum()}")
print("\nright marks by distance to the radar and rotation")
print(m.assign(far=pd.cut(m.km, [0, 50, 100, 150])).groupby(["far", "turn"], observed=True).right.agg(["size", "sum"]).T.to_string())

m["rise"] = m.vrot.where(m.vrot > 0) - m.vrot_12.where(m.vrot_12 > 0)
m.loc[bad, "vrot"] = np.nan
wd = draws
print("\nIN HOW MANY OF 100 PAIRS IS THE NUMBER HIGHER AT THE RIGHT MARK (99% range), against each kind")
groups = {"all wrong": wrong, "neighbour/outside": m.kind.isin(KINDS[:2]), "tornado before": m.kind == KINDS[3], "nothing, warned": m.kind == KINDS[4], "nothing, not warned": m.kind == KINDS[5]}
print(" " * 12 + "".join(f"{g:>26s}" for g in groups))
for c in ("vrot", "shear", "wide", "area", "sw", "cc", "ref", "rise", "v", "probtor10", "score", "net_place", "A", "km", "around"):
    line = f"  {c:10s}"
    for g in groups.values():
        a, b = m[m.right & m[c].notna()], m[g & m[c].notna()]
        win = (a[c].to_numpy()[:, None] > b[c].to_numpy()) + 0.5 * (a[c].to_numpy()[:, None] == b[c].to_numpy())
        G = np.zeros((len(ds), len(ds)))
        np.add.at(G, (a.day.map(at).to_numpy()[:, None], b.day.map(at).to_numpy()[None]), win)
        na, nb = (np.bincount(q.day.map(at), minlength=len(ds)).astype(float) for q in (a, b))
        with np.errstate(all="ignore"):
            r = np.einsum("ik,ij,jk->k", wd[:, :4000], G, wd[:, :4000], optimize=True) / ((na @ wd[:, :4000]) * (nb @ wd[:, :4000]))
        v = np.nanpercentile(r, [0.5, 99.5]) * 100
        line += f"{100 * win.mean():12.0f} ({v[0]:.0f} to {v[1]:.0f})".rjust(26)
    print(line)
m.drop(columns=["n"]).to_parquet(sys.argv[1].replace(".parquet", "-sorted.parquet"))
