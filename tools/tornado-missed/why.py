"""
Checks of sort.py's answer, and why the tornadoes with a trace are missed (step 2).

  python why.py <code> <work> <sorted.parquet> <rotation folder> <path 1 newer> <path 1 older> <path 2 folder> <days.txt>
"""
import glob
import sys

import numpy as np
import pandas as pd

code, work, file, rot, newer, older, two, listed = sys.argv[1:9]
sys.path.insert(0, f"{code}/tornado-together")
import rows  # noqa: E402
import count as C  # noqa: E402
import differ  # noqa: E402
import judge as J  # noqa: E402
import sort as S  # noqa: E402

if __name__ == "__main__":
    t = pd.read_parquet(file)
    r = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(f"{rot}/*.parquet"))])
    for f in ("ll", "ml"):
        r[f + "10"] = r[[f"{f}10_{m}" for m in S.BACK]].max(axis=1)
    base = r[(r.who > 0) & r.ll10.notna()]
    m = t[t.missed]
    print("how rare: missed and found ones above the level that so many of 100 places without a tornado reach")
    for s in (0.5, 1, 2, 5, 10):
        q = S.level(base.ll10.to_numpy(), base.ml10.to_numpy(), s)
        a = lambda x: 100 * ((x.ll10 >= q[0]) | (x.ml10 >= q[1])).mean()
        print(f"  {s}: missed {a(m):.0f}, found {a(t[~t.missed]):.0f}, missed lines {a(m[m.type == 'line']):.0f}")
    big = base[base.dbz >= 55]
    q = S.level(big.ll10.to_numpy(), big.ml10.to_numpy(), 10)
    print(f"against stronger storms only (55 dBZ and more, {len(big)}): radar trace of the missed {100 * ((m.ll10 >= q[0]) | (m.ml10 >= q[1])).mean():.0f}, no trace at all {(~((m.ll10 >= q[0]) | (m.ml10 >= q[1]) | m.before)).sum()}")
    top = t.day.value_counts().index[:3]
    for name, k in (("without the three biggest days", ~m.day.isin(top)), ("days with under 15 tornadoes", ~m.day.isin(t.day.value_counts()[lambda v: v >= 15].index))):
        print(f"{name}: no trace {S.share(~m[k].trace, m[k])} = {int((~m[k].trace).sum())} of {k.sum()}")
    print("missed of 100 by type:", (100 * t.groupby("type").missed.mean()).round().to_dict(), "; lines by their text only:", round(100 * t[(t.type == "line") & t.how.str.contains("text")].missed.mean()))
    # The marks of both paths near each missed tornado, right or not.
    days = open(listed).read().split()
    truth, b2 = C.Truth(work), rows.load(two, days)
    near = {i: [] for i in m.id}
    curves = {}
    for g, table in (("new", newer), ("old", f"{older}#first")):
        ds = [d for d in days if (d >= "2023") == (g == "new")]
        w_ = rows.day_weights(ds, work)
        W = np.array([w_[d] for d in ds])
        for k, q in (("one", rows.load(table, ds)), ("two", b2[b2.day.isin(ds)])):
            c = C.Counted(truth, ds, q)
            curves[g, k] = c.grid, c.n[0] @ W / W.sum()
            h = differ.threshold(c, W, 2.7)
            by = dict(tuple(q.groupby("day")))
            for d, x in m[m.group == g].groupby("day"):
                if d not in by:
                    continue
                z = J.table(by[d])
                for i in J.marks(z, h):
                    for y in x.itertuples():
                        w = y.t0 - z[0][i]
                        if -3600 <= w <= 5400:
                            n = (y.lat - z[1][i]) * J.KM - z[4][i] * w / 1000
                            e = (y.lon - z[2][i]) * J.KM * np.cos(np.radians(y.lat)) - z[3][i] * w / 1000
                            near[y.id].append((np.hypot(e, n), w / 60))
    def why(y):
        o = near[y.id]
        if any(d <= 10 and w > 30 for d, w in o):
            return "a mark, but too early (30 to 90 min)"
        if any(10 < d <= 25 and -5 <= w <= 30 for d, w in o):
            return "a mark in time, 10 to 25 km off"
        if any(d <= 10 and w < -5 for d, w in o):
            return "a mark, but too late"
        if y.one_top == 0 and y.two_top == 0:
            return "neither path had a storm or place there"
        return "low chance" if y.one_top < y.one_level / 2 and y.two_top < y.two_level / 2 else "a chance just under the level"
    m = m.assign(why=[why(y) for y in m.itertuples()])
    print(pd.crosstab(m.why, m.type.where(m.trace, "NO TRACE"), margins=True).to_string())
    # How many marks a day would it take to reach them?
    need = [np.interp(y.two_top, curves[y.group, "two"][0], curves[y.group, "two"][1]) if y.two_top else np.inf for y in m.itertuples()]
    need1 = [np.interp(y.one_top, curves[y.group, "one"][0], curves[y.group, "one"][1]) if y.one_top else np.inf for y in m.itertuples()]
    m = m.assign(need=np.minimum(need, need1))
    for name, x in (("missed with a trace", m[m.trace]), ("of them lines", m[m.trace & (m.type == "line")]), ("other", m[m.trace & (m.type == "other")])):
        print(name, len(x), "; reached by lowering a path's level to so many marks a day:", {g: int((x.need <= g).sum()) for g in (5, 8, 13, 20, 40)})
    print("lines missed with a trace: strength", m[m.trace & (m.type == "line")].ef.value_counts().sort_index().to_dict(), "; radar km, middle", m[m.trace & (m.type == "line")].radar.median().round(), "; warned before", int(m[m.trace & (m.type == "line")].before.sum()))
    print("EF2+ missed:\n", m[m.ef >= 2][["day", "ef", "km", "type", "radar", "warned", "cell", "ll10", "ml10", "trace", "why"]].round(1).to_string())
