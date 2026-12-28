"""Added after the sorting (WRONG-MARKS.md): warnings already in force when the mark began, and how the kinds lie over days.  python wrong_more.py <marks-sorted.parquet>"""
import sys
import numpy as np, pandas as pd, shapely
import base as B
import marks_scans as W
ds, d, Q, M, h = W.marks()
m = pd.read_parquet(sys.argv[1])
war = B.prepare.warnings(B.WORK)
def first(k, i):
    t, lat, lon, e, n = (x[i] for x in Q[k][:5])
    got = []
    for v in war:
        a, b = max(v["t0"], t - 300), min(v["t1"], t + 1800)
        if a < b:
            s = np.arange(a, b + 1, 60) - t
            x = shapely.contains_xy(v["area"], lon + e * s / 1000 / (B.J.KM * np.cos(np.radians(lat))), lat + n * s / 1000 / B.J.KM)
            if x.any():
                got.append(s[x][0] / 60)
    return min(got) if got else np.inf
m["warn_at"] = [first(a.day, a.i) for a in m.itertuples()]
assert (np.isfinite(m.warn_at) == m.warned).all()
g = pd.cut(m.warn_at, [-9, 0, 30, np.inf], labels=["in force at the mark", "came within 30 min after", "none"], include_lowest=True)
print(m.groupby(g, observed=False).right.agg(["size", "sum"]).to_string())
for k in ("nothing near, warned", "nothing near, not warned", "tornado before", "wrong neighbour"):
    c = m[m.kind == k].day.value_counts()
    print(k, len(m[m.kind == k]), "; biggest days", c.head(4).to_dict(), "; right marks those days", [int(m.right[m.day == x].sum()) for x in c.head(4).index])
r = m[(m.turn == "strong")]
print("strong rotation, by distance:", r.groupby(pd.cut(r.km, [0, 50, 100, 150]), observed=True).right.agg(["size", "sum"]).to_dict())
r = m[m.kind == "tornado before"]
a = m[m.right]
for lo, hi in ((-99, -3), (-3, 3), (3, 99)):
    f = lambda q: int(((q.rise > lo) & (q.rise <= hi)).sum())
    print(f"vrot change over 12 min {lo} to {hi} m/s: right {f(a)}, tornado before {f(r)}, other wrong {f(m[~m.right & (m.kind != 'tornado before')])}")
print("months of unwarned nothing near", m[m.kind == "nothing near, not warned"].day.str[:7].value_counts().to_dict())
