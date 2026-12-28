#!/usr/bin/env python3
"""FLAGGABLE.md's tables, for explaining only:  python flaggable.py <work> <lost.parquet> <lost-low.parquet> <low-scans.parquet>"""
import sys

import numpy as np
import pandas as pd

work, lost, low, scans = sys.argv[1:5]
COLUMN, FAR, SPEED, APART = 6.1, 100, 18.5, 8
m = pd.read_parquet(low).merge(pd.read_parquet(lost)[["id", "looks"]], on="id", validate="1:1")
text, own = {}, {}  # with the text of the whole outbreak, and the tornado's own alone
for y in sorted({d[:4] for d in m.day}):
    e = pd.read_csv(f"{work}/events/{y}.csv.gz", dtype=str, usecols=["EVENT_ID", "EPISODE_NARRATIVE", "EVENT_NARRATIVE"]).fillna("")
    text |= dict(zip(e.EVENT_ID, (e.EPISODE_NARRATIVE + " " + e.EVENT_NARRATIVE).str.lower()))
    own |= dict(zip(e.EVENT_ID, e.EVENT_NARRATIVE.str.lower()))
s = m.id.map(text).fillna("")
has = lambda p: s.str.contains(p, regex=True).to_numpy()
tropical, spout = has(r"tropical (?:storm|depression|cyclone)|hurricane|post-tropical|remnants? of (?:tropical|[a-z]+ (?:moved|brought))"), has(r"land ?spout|water ?spout")
line = m.line.to_numpy(bool) | has(r"\bqlcs\b|squall|line of (?:strong |severe )*(?:thunder)?storms|\bbow(?:ing)?\b|quasi-linear")
m["sort"] = np.select([tropical, spout, line, m.km > FAR, (m.ef <= 0) & (m.length < 3)], ["tropical", "landspout, waterspout", "line", "far, single", "short and weak, single"], "other single")
warned = (m.lead >= 5).to_numpy()
seen = np.array([sum(5 <= (t - u) / 60 <= 30 and z >= COLUMN for u, z, *_ in l) >= 2 for l, t in zip(m.looks, m.t0)])
m["flag"] = np.select([warned, seen], ["warned", "on the screen"], "nothing")
m["clean"] = warned & (m.said == "radar indicated") & ~m.earlier
m["lost"] = m.by_line != "before"
days = sorted(open(sys.argv[5]).read().split()) if len(sys.argv) > 5 else sorted(m.day.unique())
block = pd.to_datetime(m.day).map(lambda d: d.toordinal() // 5).to_numpy()
u, who = np.unique(block, return_inverse=True)
D = np.random.default_rng(0).multinomial(len(u), np.full(len(u), 1 / len(u)), 4000)


def share(yes, of):
    a, b = np.bincount(who, yes & of, len(u)), np.bincount(who, of, len(u))
    r = 100 * (D @ a) / np.maximum(D @ b, 1)
    return f"{100 * a.sum() / max(b.sum(), 1):3.0f} [{np.percentile(r, 5):.0f} to {np.percentile(r, 95):.0f}]"


L, S = m.lost.to_numpy(), m.sort.to_numpy()
order = ["tropical", "landspout, waterspout", "line", "far, single", "short and weak, single", "other single"]
print(f"{len(m)} tornadoes, {L.sum()} lost by the join, {(m.by_one != 'before').sum()} by path 1; of the join's {(m.by_line == 'late').sum()} found late")
print(f"{'kind':26s}{'all':>5s}{'lost':>6s}  lost of 100        of the lost: warned 5+ min | on the screen | nothing     warned, clean   EF2+ lost (warned)")
for k in [*order, "all"]:
    of = np.ones(len(m), bool) if k == "all" else S == k
    g = L & of
    f = [share((m.flag == x).to_numpy(), g) for x in ("warned", "on the screen", "nothing")]
    n = [int((g & (m.flag == x)).sum()) for x in ("warned", "on the screen", "nothing")]
    strong = g & (m.ef >= 2).to_numpy()
    print(f"{k:26s}{of.sum():5d}{g.sum():6d}  {share(L, of):18s} " + " | ".join(f"{a:4d} = {b}" for a, b in zip(n, f)) + f"   {int((g & m.clean).sum()):4d}   {strong.sum():4d} ({(strong & warned).sum()})")
print("\nover each other, among the lost: landspouts in a line", int((L & spout & line).sum()), "| tropical in a line", int((L & tropical & line).sum()), "| lines farther than 100 km", int((L & (S == "line") & (m.km > FAR)).sum()), "| short and weak in lines", int((L & (S == "line") & (m.ef <= 0) & (m.length < 3)).sum()), "| lines by the text alone", int(((S == "line") & ~m.line).sum()))
o = m.id.map(own).fillna("").str.contains(r"\bqlcs\b|squall|line of (?:strong |severe )*(?:thunder)?storms|\bbow(?:ing)?\b|quasi-linear", regex=True).to_numpy()
for name, x in (("line by the rain alone", m.line.to_numpy(bool)), ("line by the rain or the tornado's own text", m.line.to_numpy(bool) | o)):
    x = x & ~tropical & ~spout
    g = x & L
    print(f"{name}: {x.sum()}, lost {share(L, x)}; of the lost warned {share((m.flag == 'warned').to_numpy(), g)}, on the screen {share((m.flag == 'on the screen').to_numpy(), g)}")
print("\nwarned 5 minutes or more, lost by the join: what this path had at best before touchdown")
for k in order:
    g = m[L & warned & (S == k)]
    print(f"  {k:26s}{len(g):4d}  chance {g.best_before.median():.2f}  rotation {g.rot7.median():.1f}  STP {g.e_stp_avg.median():.2f}  shear 0-6 km {g.e_sh6_avg.median():.0f}  hour by the sun {g.sun.median():.0f}  lead {g.lead.median():.0f} min  another tornado before {100 * g.earlier.mean():.0f} of 100")

q = pd.read_parquet(scans, columns=["day", "t", "lat", "lon", "east", "north", "f_vrot", "s_vrot", "f_km", "s_km"])
by = dict(tuple(q.groupby(q.day.astype(str))))
f, z = np.full(len(m), np.nan), np.full(len(m), np.nan)
for i, a in enumerate(m.itertuples()):
    if a.day in by:
        g = by[a.day]
        g = g[(g.t >= a.t0 - 1800) & (g.t < a.t0)]
        w = a.t0 - g.t.to_numpy()
        y = (g.lat - a.lat) * 111.195 + g.north * w / 1000
        x = (g.lon - a.lon) * 111.195 * np.cos(np.radians(a.lat)) + g.east * w / 1000
        g = g[np.hypot(x, y) <= 10]
        g = g[g.f_vrot.notna() & g.s_vrot.notna()]
        if len(g):  # both at the same moments
            f[i], z[i] = g.f_vrot.max(), g.s_vrot.max()
both = np.isfinite(f)
there = m.day.isin(by).to_numpy()
apart = both & (np.maximum(f, z) >= SPEED) & (abs(f - z) >= APART)
print(f"\ntwo radars: {there.sum()} tornadoes on its days, {both.sum()} with both; they disagree at {share(apart, both)} of those; among the lost {share(apart, both & L)} ({(apart & L).sum()}), found before {share(apart, both & ~L)}")
print("  the second one sees more:", int((apart & L & (z > f)).sum()), "of the lost,", int((apart & ~L & (z > f)).sum()), "of the found | the nearest under 18.5 and the second over it, lost:", int((both & L & (f < SPEED) & (z >= SPEED)).sum()), "| of the lost that disagree, warned 5+:", int((apart & L & warned).sum()))
m.drop(columns=["looks"]).to_parquet(lost.replace("lost.parquet", "lost-kinds.parquet"))
