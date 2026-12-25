"""
Was the hail already falling? Two side numbers that decide nothing (PLAN.md).

  python falling.py open|closed
a. The pair without storms, giant or small, whose MESH was 2 inches or more already 45 to 35 minutes before T.
b. How late reports are: when the storm's cell came to the reported place, against T, for the giant ones.
"""
import sys

import numpy as np
import pandas as pd

import analyze as A
import clogit as C
import final
from storms import en
from where import WORK, check


def early(w):
    """Largest MESH from 45 to 35 minutes before T; missing if the cell wasn't there yet."""
    return w[(w.lead >= -45) & (w.lead <= -35)].groupby("name").mesh.max()


def late(s, w, mesh, km):
    """Minutes from the first scan with a cell of `mesh` inches within `km` of the reported place to T; and from the cell's nearest point to T."""
    first, near = {}, {}
    g = dict(list(w.groupby("name")))
    for r in s.itertuples():
        q = g[r.name].sort_values("t")
        dx, dy = en(q.lat.to_numpy(), q.lon.to_numpy(), r.lat, r.lon)
        d = np.hypot(dx, dy)
        k = np.flatnonzero((d <= km) & (q.mesh.to_numpy() >= mesh))
        first[r.name] = -q.lead.iloc[k[0]] if len(k) else np.nan
        # The nearest point on the straight way of the last 20 minutes, which may also lie after T.
        m = q.lead.to_numpy() >= q.lead.max() - 20
        if m.sum() >= 3:
            t = q.lead.to_numpy()[m]
            (u, x), (v, y) = np.polyfit(t, dx[m], 1), np.polyfit(t, dy[m], 1)
            near[r.name] = float(np.clip((u * x + v * y) / max(u * u + v * v, 1e-9), -30, 30))
    return pd.Series(first), pd.Series(near)


if __name__ == "__main__":
    part = sys.argv[1]
    check(part)
    t, d = final.load(part)
    S = d["real"]
    w = pd.read_parquet(f"{WORK}/way-{part}.parquet")
    e = S.name.map(early(w))
    print("a. MESH of 2 inches or more 45 to 35 minutes before:", f"{100 * (e[S.tor] >= 2).mean():.0f}% of the giant, {100 * (e[~S.tor] >= 2).mean():.0f}% of the small storms; no value {100 * e.isna().mean():.0f}%")
    f = lambda q: A.line(C.odds(q, "pair", A.BASE + A.TOOLS, A.CURVE))
    print("   the pair with all          ", f(S))
    print("   without those              ", f(S[~(e >= 2)]))
    print("   without those and unknown  ", f(S[e < 2]))
    print("b. Minutes from the cell's arrival to the report (positive: the report is later). Middle value (a quarter below, a quarter above)")
    for name, s in (("giant", S[S.tor]), ("small", S[~S.tor].drop_duplicates("name"))):
        for mesh, km in ((1.5, 5), (1.5, 8), (1.0, 5)):
            a, n = late(s, w, mesh, km)
            q = a.quantile([0.5, 0.25, 0.75]).round(1).tolist()
            print(f"   {name}: first MESH of {mesh} in within {km} km: {q[0]} ({q[1]} to {q[2]}), {a.notna().sum()} of {len(a)} storms")
        q = n.quantile([0.5, 0.25, 0.75]).round(1).tolist()
        print(f"   {name}: cell nearest to the place: {q[0]} ({q[1]} to {q[2]}), {n.notna().sum()} storms")
