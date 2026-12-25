#!/usr/bin/env python3
"""
Where this path loses its tornadoes, by WHERE-LOST.md. It explains, it doesn't choose.

  python lost.py <work> <list of days> <blend scores> <all chances> <warnings> <folder of lost_read.py> <out.parquet>
"""
import os, sys

import numpy as np
import pandas as pd
import pyarrow.parquet as pq
import shapely

import rounds as C

sys.modules.pop("judge")
import learn as L  # noqa: E402
from truth import km  # noqa: E402

sys.path.insert(0, os.path.join(L.HERE, "../tornado-proof"))
import prepare  # noqa: E402

J, O, B = C.J, C.places.O, L.places.O.begins
GOAL, FLOOR, LOW, CALC = 2.7, 2.4, 0.0112, 30
NUMBERS = ["lls_max3", "lls_max3_best", "ll_top", "ll_sum", "ll_n8", "mls_max3", "ml_top", "ref_max5", "vil_max5", "et18_max5", "mesh_max12", "others_40", "age", "e_stp_avg", "e_srh1_avg", "e_cape3_avg", "e_sh6_avg", "e_lcl", "r_km"]


def level(q, w):
    by, none = dict(tuple(q.groupby("day"))), q[:0]
    grid = np.unique(np.quantile(q.score, np.linspace(0.3, 0.999, 90)))
    n = np.stack([C.counted((d, by.get(d, none), grid, []))[0] for d in w.index], 1)
    return float(np.interp(-GOAL, -(n @ w.to_numpy() / w.sum()), grid)), grid, n


def hits(x, t, la, lo, e, n):
    """Rows from which a mark would be right about this one tornado."""
    return C.places.right([x], t, la, lo, e, n)[0]


def main(work, listed, scores, everything, warnings, lost, out):
    days = sorted(open(listed).read().split())
    w = pd.Series(L.weights(days, work)).sort_index()
    q = pd.read_parquet(scores)
    q = q[q.day.astype(str).isin(set(days))].assign(day=lambda a: a.day.astype(str))
    h, grid, marks = level(C.cut(q, len(days)), w)
    print(f"{len(days)} days, level {h:.3f} at {GOAL} marks a day (weighted); on these days as they are {np.interp(h, grid, marks.sum(1) / len(days)):.1f} a day")
    every, war = O.tornadoes(work), prepare.warnings(os.path.dirname(os.path.abspath(warnings)))
    chance = pd.read_parquet(everything, columns=["day", "row", "score", "net"])
    chance = dict(tuple(chance.assign(day=chance.day.astype(str)).groupby("day")))
    by, rows, half = dict(tuple(q.groupby("day"))), [], []
    for d in days:
        b = B(d)
        t = L.load(f"{work}/tables", d, [*(c for c in NUMBERS if c != "r_km"), "lls_max7", "r_km", "_seen", "_t", "_lat", "_lon", "_east", "_north", "_track", "_row"]).to_pandas()
        t = t.merge(chance.get(d, pd.DataFrame(columns=["row", "score", "net"])).rename(columns={"row": "_row"})[["_row", "score", "net"]], on="_row", how="left")
        se, la, lo, e, n = (t[c].to_numpy(float) for c in ("_seen", "_lat", "_lon", "_east", "_north"))
        f = pd.read_parquet(f"{work}/fields/{d}.parquet", columns=["t", "ready", "lat", "lon", "lls_max7"])
        here = [x for x in every if x["day"] == d]
        around = [x for x in every if abs(x["t0"] - b - 43200) < 54000]
        x = J.table(by[d][by[d].score >= h] if d in by else q[:0])
        first, p = {}, J.path(around)
        for i in J.marks(x, h):
            for k in J.right(x, i, p):
                i_ = around[k]["id"]
                first[i_] = min(first.get(i_, np.inf), x[0][i])
        # Ordinary half hours of this path's places: no tornado within 60 km and 2 hours.
        far = np.ones(len(t), bool)
        for a in around:
            far &= ~((abs(se - a["t0"]) < 7200) & (km(la, lo, a["lat"], a["lon"]) < 60)) if len(t) else far
        g = t[far & (se >= b) & (se < b + 86400)]
        g = g.groupby([g._track, (g._seen // 1800).astype(int)]).agg(rot=("lls_max7", "max"), best=("score", "max"))
        half.append(g.assign(day=d))
        read = pd.read_parquet(f"{lost}/{d}.parquet")
        for a in here:
            r = read[(read.id == a["id"])].sort_values("t")
            ago = r[(r.before >= 0) & (r.before <= 30)]
            km_ = float(np.min(km(a["lat"], a["lon"], L.SITES[:, 0], L.SITES[:, 1])))
            o = dict(day=d, id=a["id"], ef=a["ef"], t0=a["t0"], km=km_, first=first.get(a["id"], np.nan), steps=int(ago.rot7.notna().sum()), rot7=ago.rot7.max(), rot3=ago.rot3.max(), rain=ago.rain.max())
            end = r[r.long.notna()]
            o["line"] = bool(len(end) and end.long.iloc[-1] >= 100 and end.long.iloc[-1] ** 2 >= 5 * end.area.iloc[-1])
            o["looks"] = [(float(u), float(z), float(v), float(s)) for u, z, v, s in zip(r.up + CALC, r.rot7, r.rot3, r.t) if z == z]
            k = np.flatnonzero((se >= a["t0"] - 1800) & (se <= a["t1"] + 300)) if len(t) else np.zeros(0, int)
            k = k[hits(a, se[k], la[k], lo[k], e[k], n[k])] if len(k) else k
            pre = k[se[k] < a["t0"]]
            o |= dict(places=len(pre), after=len(k) - len(pre), first_place=float(se[pre].min()) if len(pre) else np.nan)
            s = t.score.to_numpy(float)[k]
            o["best"] = float(np.nanmax(s)) if len(s) and np.isfinite(s).any() else (0.001 if len(k) else np.nan)
            m = pre[np.nanargmax(np.nan_to_num(t.score.to_numpy(float)[pre], nan=-1))] if len(pre) else None
            o["best_before"] = float(np.nan_to_num(t.score.iloc[m], nan=0.001)) if m is not None else np.nan
            sc = np.nan_to_num(t.score.to_numpy(float), nan=0.001)
            o["chance_first"] = float(sc[pre[np.argmin(se[pre])]]) if len(pre) else np.nan
            for u, v in ((20, 30), (10, 20), (5, 10), (0, 5)):
                k_ = pre[(a["t0"] - se[pre] > u * 60) & (a["t0"] - se[pre] <= v * 60)]
                o[f"chance_{u}"] = float(sc[k_].max()) if len(k_) else 0.0
                o[f"rot_{u}"] = r.rot7[(r.before > u) & (r.before <= v)].max()
            o["picture"] = bool(len(pre) and t.net.iloc[pre].notna().any())
            o |= {c: float(t[c].iloc[m]) if m is not None else np.nan for c in NUMBERS}
            # Why no place: a place of the first filter near by at all, and was it known in time?
            z = f[(f.t >= a["t0"] - 1860) & (f.t <= a["t0"])]
            if len(z) and len(r):
                spot = r.set_index("t").reindex(z.t)
                dist = km(z.lat.to_numpy(), z.lon.to_numpy(), spot.lat.to_numpy(float), spot.lon.to_numpy(float))
                o["near"], o["intime"] = float(np.nanmin(dist)) if np.isfinite(dist).any() else np.inf, bool(((dist <= 10) & (z.ready + 30 < a["t0"])).any())
            else:
                o["near"], o["intime"] = np.inf, False
            v = [c for c in war if c["t0"] < a["t0"] and c["t1"] > a["t0"] - 1800 and shapely.contains_xy(c["area"], a["lon"], a["lat"])]
            o["warned"] = max(min(c["t0"] for c in v if c["t1"] > a["t0"]), a["t0"] - 1800) if any(c["t1"] > a["t0"] for c in v) else np.nan
            rows.append(o)
    m, half = pd.DataFrame(rows), pd.concat(half)
    m.to_parquet(out)
    half.reset_index(drop=True).to_parquet(out.replace(".parquet", "-ordinary.parquet"))
    show(m, half, h, days, grid, marks)


def kind(m, h, column):
    c = m.rot7 >= column
    return np.select(
        [m["first"] < m.t0, m["first"] >= m.t0, (m.km > 150) | (m.steps == 0), ~c, m.places == 0, m.best < LOW, m.best < h],
        ["found before", "found late", "A nothing to read", "B no column", "C no place of ours", "D chance under 0.0112", "E scored low"], "F over the level, no right mark")


def show(m, half, h, days, grid, marks):
    draws = J.draws(days)[:, :2000]
    at = m.day.map({d: i for i, d in enumerate(days)}).to_numpy()

    def share(yes, of=None):
        of = np.ones(len(m), bool) if of is None else np.asarray(of)
        a, b = (np.bincount(at[k], minlength=len(days)) for k in (np.asarray(yes) & of, of))
        r = 100 * (a @ draws) / np.maximum(b @ draws, 1)
        return f"{100 * a.sum() / max(b.sum(), 1):5.1f} [{np.percentile(r, 5):.0f} to {np.percentile(r, 95):.0f}]"

    cols = {f"{x}": float(np.percentile(half.rot, 100 - x)) for x in (5, 10, 20)}
    print("ordinary half hours:", len(half), "; level of a column (0.001/s) for 5, 10, 20 of 100:", {k: round(v, 1) for k, v in cols.items()})
    m = m.assign(kind=kind(m, h, cols["10"]))
    names = ["found before", "found late", "A nothing to read", "B no column", "C no place of ours", "D chance under 0.0112", "E scored low", "F over the level, no right mark"]
    print(f"\n1. {len(m)} tornadoes")
    for k in names:
        z = m[m.kind == k]
        print(f"  {k:34s}{len(z):5d}  {share(m.kind == k)}  EF2+ {int((z.ef >= 2).sum()):3d}")
    for t, of in (("EF0, unknown", m.ef <= 0), ("EF1", m.ef == 1), ("EF2+", m.ef >= 2), ("radar under 60 km", m.km < 60), ("60 to 100 km", m.km.between(60, 100, inclusive="left")), ("over 100 km", m.km >= 100), ("line", m.line), ("single", ~m.line)):
        print(f"  {t:18s}{int(of.sum()):5d}  " + "  ".join(f"{k[:1] if k[1] == ' ' else k[6:]} {100 * (m.kind[of] == k).mean():.0f}" for k in names))
    for x in ("5", "20"):
        print(f"  with a column's level for {x} of 100:", {k[:12]: int(v) for k, v in pd.Series(kind(m, h, cols[x])).value_counts().sort_index().items()})
    z = m[m.kind == "B no column"]
    print("  B: radar within 100 km", int((z.km < 100).sum()), "beyond", int((z.km >= 100).sum()), "; no place of ours either", int((z.places == 0).sum()), "; under the floor", int((z.rot7 < FLOOR).sum()), "; highest chance over the level", int((z.best >= h).sum()), "; middle", round(z.rot7.median(), 1))
    z = m[m.kind == "C no place of ours"]
    why = np.select([z.near > 10, ~z.intime], ["no place within 10 km", "came too late"], "place near, its mark would have gone elsewhere")
    print("  C, why:", pd.Series(why).value_counts().to_dict(), "; rotation under the floor", int((z.rot3 < FLOOR).sum()), "; no 35 dBZ", int((z.rain < 35).sum()), "; a right place only after touchdown", int((z.after > 0).sum()))
    z = m[m.kind == "E scored low"]
    print("  E, highest chance:", pd.cut(z.best, [0, 0.03, 0.06, 0.1, 0.15, 0.2, h]).value_counts().sort_index().to_dict(), "; without a picture", int((~z.picture).sum()))
    print("  chance of a found one to have the higher number (50: none), 90%:")
    a = m[m.kind == "found before"]
    from scipy.stats import rankdata
    for c in NUMBERS:
        u, v = a[[c, "day"]].dropna(), z[[c, "day"]].dropna()
        r = rankdata(np.r_[u[c], v[c]])
        one = lambda: 100 * (r[: len(u)].sum() - len(u) * (len(u) + 1) / 2) / (len(u) * len(v))
        got = []
        i, k = (g.day.map({d: j for j, d in enumerate(days)}).to_numpy() for g in (u, v))
        big = (np.sign(u[c].to_numpy()[:, None] - v[c].to_numpy()) + 1) / 2
        for w in draws.T[:400]:
            got.append(100 * (w[i] @ big @ w[k]) / max(w[i].sum() * w[k].sum(), 1))
        print(f"    {c:14s}{one():5.0f} [{np.percentile(got, 5):.0f} to {np.percentile(got, 95):.0f}]")
    print("  F, missing by:", m[m.kind.str[0] == "F"].km.describe().round().to_dict())

    print("\n2. Minutes before touchdown (at most 30), of 100 tornadoes")
    col = lambda lv, k: np.array([min([a for a, *z, s in l if z[k] >= lv and a < t], default=np.nan) for l, t in zip(m.looks, m.t0)])
    lines = {"as it is": m["first"].where(m["first"] < m.t0), "perfect from our first place": m.first_place, "perfect from the first column": col(cols["10"], 0), "  column for 5 of 100": col(cols["5"], 0), "  column for 20 of 100": col(cols["20"], 0), "  column within 3 km": col(cols["10"], 1), "first warning": m.warned}
    for k, v in lines.items():
        s = ((m.t0 - v) / 60).clip(upper=30).fillna(0)
        print(f"  {k:32s} any {share(s > 0)}  5+ {share(s >= 5)}  10+ {share(s >= 10)}  15+ {share(s >= 15)}  EF2+ 10+ {share(s >= 10, m.ef >= 2)}; middle of those {s[s > 0].median():.0f} min")
    s = lambda v: ((m.t0 - v) / 60).clip(upper=30)
    f = m["first"] < m.t0
    print("  found ones only: as it is", round(s(m["first"])[f].median(), 1), "min, from our first place", round(s(m.first_place)[f].median(), 1), ", from the first column", round(s(pd.Series(lines["perfect from the first column"]))[f].median(), 1))
    print("  middle of the chance at our first place: found before", round(m.chance_first[f].median(), 3), ", all", round(m.chance_first.median(), 3))
    late = m.kind == "found late"
    for name, g in (("found before", f), ("found late", late), ("scored low", m.kind == "E scored low")):
        print(f"  {name:13s} highest chance (middle) 20-30, 10-20, 5-10, 0-5 min before:", *(round(m[f"chance_{u}"][g].median(), 2) for u in (20, 10, 5, 0)), "; rotation", *(round(m[f"rot_{u}"][g].median(), 1) for u in (20, 10, 5, 0)))
    print("  found late, never over the level before touchdown:", int((late & ~(m.best_before >= h)).sum()), "of", int(late.sum()))
    g = m[m.kind != "A nothing to read"]
    for lv in (8, 10, 12):
        print(f"  rotation of {lv} or more within 7 km before touchdown: {100 * (g.rot7 >= lv).mean():.0f} of 100 tornadoes, {(half.rot >= lv).sum() / len(days):.0f} ordinary half hours a day")
    print(f"  ordinary half hours of our places: {len(half) / len(days):.0f} a day; with a column {100 * (half.rot >= cols['10']).mean():.0f} of 100; chance of 0.0112 or more {100 * (half.best >= LOW).mean():.1f} of 100; over the level {100 * (half.best >= h).mean():.2f}")

    print("\n3. Lowering the level only: marks a day on these days as they are, tornadoes whose highest chance reaches it")
    for x in (h, 0.2, 0.15, 0.1, 0.06, 0.03, LOW):
        print(f"  {x:.3f}: {np.interp(x, grid, marks.sum(1) / len(days)) if x >= grid[0] else np.nan:6.1f} marks a day, {100 * (m.best_before >= x).mean():.0f} of 100 before touchdown")


if __name__ == "__main__":
    main(*sys.argv[1:8])
