"""
How a storm moves against the others, whom it meets, and where it stands among them (PLAN.md). No tornado is read here.

  python measure.py <newer-days.parquet> <list of days> <lists> <pictures> <out> [processes]

One row for each storm and 10 minutes with a "net-line" chance of 0.01 or more (the first one). Lists count 7.5 minutes after their
minute, pictures from their upload; a row uses what was there 30 seconds before `known`.
"""
import gzip
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [f"{HERE}/../tornado-look", f"{HERE}/../tornado-look/v2"]
import chains  # noqa: E402
import storms  # noqa: E402

KM, LIST_S, CALC_S, STEP, FRAMES = 111.195, 450, 30, 360, 7
HALF, PX = 60, 2.0  # a view: 120 x 120 km around the storm, 2 km a point, up is where it moves with the others
CELL, PEAK, CORE, SMALL = 40, 50, 45, 8  # dBZ: edge of a cell, its core, "end"; points (32 km2)
NAMES = ["right", "along", "right_more", "met", "met_size", "meets", "met_side", "crowd", "inflow", "end"]


def km_to(lat, lon, la, lo):
    return (lon - lo) * KM * np.cos(np.radians(la)), (lat - la) * KM


def slope(t, x, y):
    """Motion in m/s by a straight line through places in km."""
    a = t - t.mean()
    s = (a * a).sum()
    return (a * x).sum() / s * 1000, (a * y).sum() / s * 1000


def fitted(t, lat, lon, now, lo, hi):
    """Motion from the storm's own places between lo and hi seconds ago; None with less than 3 places or 10 minutes, or places 3 km off the line."""
    k = (now - t >= lo) & (now - t < hi)
    if k.sum() < 3 or np.ptp(t[k]) < 600:
        return None
    x, y = km_to(lat[k], lon[k], lat[k][-1], lon[k][-1])
    e, n = slope(t[k], x, y)
    a = (t[k] - t[k].mean()) / 1000
    off = np.sqrt(np.mean((x - x.mean() - e * a) ** 2 + (y - y.mean() - n * a) ** 2))
    return (e, n) if off <= 3 else None


def kept(t, radar, name, j):
    """The cells of the same radar and number as cell j, going back without a gap of over 15 minutes: at a new number the list's place jumps."""
    k = np.flatnonzero((radar[: j + 1] == radar[j]) & (name[: j + 1] == name[j]))
    cut = np.flatnonzero(np.diff(t[k]) > 900)
    return k[cut[-1] + 1 :] if len(cut) else k


class Pictures:
    def __init__(self, folder):
        i = pd.read_csv(f"{folder}/index.csv")
        self.folder, self.at = folder, {r.step: (r.t, r.up) for r in i.itertuples()}
        self.kept = {}

    def get(self, step):
        if step not in self.kept:
            if len(self.kept) > 24:
                self.kept.pop(next(iter(self.kept)))
            with gzip.open(f"{self.folder}/{step}.npy.gz") as f:
                self.kept[step] = np.load(f)
        return self.kept[step]

    def view(self, step, lat, lon, e, n, half=HALF):
        """Echo around a place; rows go forward along (e, n), columns to its right."""
        g = np.arange(-half, half + PX / 2, PX)
        f, r = np.meshgrid(g, g, indexing="ij")
        x, y = f * e + r * n, f * n - r * e
        i = np.rint((54.99 - (lat + y / KM)) / 0.02).astype(int)
        j = np.rint((lon + x / (KM * np.cos(np.radians(lat))) + 129.99) / 0.02).astype(int)
        ok = (i >= 0) & (i < 1750) & (j >= 0) & (j < 3500)
        return np.where(ok, self.get(step)[np.clip(i, 0, 1749), np.clip(j, 0, 3499)], 0), f, r


def cores(v):
    """Cells: 40 dBZ and more in one piece (touching corners count), 32 km2 and more, somewhere 50 dBZ."""
    m, n = ndimage.label(v >= CELL, np.ones((3, 3)))
    size = np.bincount(m.ravel(), minlength=n + 1)
    top = np.zeros(n + 1)
    np.maximum.at(top, m.ravel(), v.ravel())
    m[(size[m] < SMALL) | (top[m] < PEAK)] = 0
    return m


def own(m, f, r):
    """The storm's core: the one nearest to its place, at most 10 km away."""
    k = np.flatnonzero(m.ravel())
    if not len(k):
        return 0
    d = np.hypot(f.ravel()[k], r.ravel()[k])
    return int(m.ravel()[k[d.argmin()]]) if d.min() <= 10 else 0


def meetings(views, push):
    """
    Mergers between pictures: [(index of the first picture as one, size km2, side km, forward km)]. Before it two pictures with another cell
    that comes nearer to the storm; in it most of that core, moved with the ordinary storms (push: points forward and right a step), lies in the storm's; and still one in the next picture.
    """
    out, S = [], [own(*x) if x is not None else 0 for x in views]
    for i in range(1, len(views) - 1):
        if not (S[i - 1] and S[i] and S[i + 1]):
            continue
        m0, (m, f, r), m2 = views[i - 1][0], views[i], views[i + 1][0]
        mine = m == S[i]
        for c in np.unique(m[(m > 0) & ~mine]):
            a, b = np.nonzero(m == c)
            pf, pr = f[a, b].mean(), r[a, b].mean()
            if np.hypot(pf, pr) > 30 or np.hypot(f[a, b], r[a, b]).min() > 15:  # it meets the storm, not the far end of its line
                continue
            u, w = np.clip(np.rint(a + push[0]).astype(int), 0, len(m) - 1), np.clip(np.rint(b + push[1]).astype(int), 0, len(m) - 1)
            if (m2[u, w] == S[i + 1]).mean() < 0.5:
                continue
            # A picture earlier it was a core of its own, too, and not nearer.
            u, w = np.clip(np.rint(a - push[0]).astype(int), 0, len(m) - 1), np.clip(np.rint(b - push[1]).astype(int), 0, len(m) - 1)
            q = m0[u, w]
            q = q[q > 0]
            if not len(q):
                continue
            q = np.bincount(q).argmax()
            if q == S[i - 1]:
                continue
            was = m0 == q
            if np.hypot(f[was].mean(), r[was].mean()) < np.hypot(pf, pr) + 0.5:  # it has to come nearer to the storm's place
                continue
            if i + 2 < len(views) and views[i + 2] is not None:
                u, w = np.clip(np.rint(a + 2 * push[0]).astype(int), 0, len(m) - 1), np.clip(np.rint(b + 2 * push[1]).astype(int), 0, len(m) - 1)
                q = views[i + 2][0][u, w]
                if ((q > 0) & (q != S[i + 2])).mean() > 0.3:
                    continue
            out.append((i + 1, len(a) * PX * PX, pr, pf))
    return out


def soon(m, s, f, r, before, push):
    """Will another core be within 8 km (edge to edge) of the storm's in 20 minutes, moving on as in the last 6?"""
    if not s or before is None:
        return 0.0
    m0 = before[0]
    mine = m == s
    d = ndimage.distance_transform_edt(~mine) * PX
    for c in np.unique(m[(m > 0) & ~mine]):
        a, b = np.nonzero(m == c)
        gap = d[a, b].min()
        if gap <= 4 or gap > 25:
            continue
        u, w = np.clip(np.rint(a - push[0]).astype(int), 0, len(m) - 1), np.clip(np.rint(b - push[1]).astype(int), 0, len(m) - 1)
        q = m0[u, w]
        q = q[q > 0]
        if not len(q):
            continue
        k = m0 == np.bincount(q).argmax()
        vf, vr = f[a, b].mean() - f[k].mean(), r[a, b].mean() - r[k].mean()
        if np.hypot(vf, vr) > 9:  # 25 m/s against the storm: another core, not the same one
            continue
        for n in (1, 2, 3):
            u, w = np.rint(a + n * vf / PX).astype(int), np.rint(b + n * vr / PX).astype(int)
            ok = (u >= 0) & (u < len(m)) & (w >= 0) & (w < len(m))
            if ok.any() and d[u[ok], w[ok]].min() <= 4:
                return 1.0
    return 0.0


def day(a, keep=False):
    table, d, lists, pics = a
    n = pd.read_parquet(table, columns=["day", "storm", "known", "lat", "lon", "east", "north", "second"], filters=[("day", "==", d)])
    n = n[n.second >= 0.01]
    n["k"] = n.known.astype("int64") // 1000
    n = n.sort_values(["storm", "k"], kind="stable")
    n = n[~n.assign(w=n.k // 600).duplicated(["storm", "w"])]
    L = pd.read_parquet(f"{lists}/{d}.parquet")
    e = storms.link(chains.eligible(L, 3))
    ch = {s: (g.t.to_numpy(float), g.lat.to_numpy(float), g.lon.to_numpy(float), g.u.to_numpy(float) * 1000, g.v.to_numpy(float) * 1000, g.radar.to_numpy(), g.STORM_ID.to_numpy()) for s, g in e.sort_values("t", kind="stable").groupby("storm")}
    o = L[(L["rank"] < 3) & ~L.tvs & (L.SKNT > 0) & (L.RANGE <= 150) & (L.MAX_DBZ >= 40)].sort_values("t", kind="stable")
    ot, ola, olo = o.t.to_numpy(float), o.LAT.to_numpy(float), o.LON.to_numpy(float)
    sp, dr = o.SKNT.to_numpy(float) * 0.514444, np.radians(o.DRCT.to_numpy(float))
    ou, ov = -sp * np.sin(dr), -sp * np.cos(dr)
    P, out, seen = Pictures(pics), [], []
    for q in n.sort_values("k").itertuples():
        now = q.k - CALC_S
        x = dict.fromkeys(NAMES, np.nan) | {"off": np.nan}
        if q.storm not in ch:
            out.append(x)
            seen.append(None)
            continue
        t, la, lo, u, v, rad, name = ch[q.storm]
        j = np.flatnonzero(t + LIST_S <= now)[-1]
        x["off"] = float(np.hypot(*km_to(la[j] + v[j] * (now - t[j]) / 1000 / KM, lo[j] + u[j] * (now - t[j]) / 1000 / (KM * np.cos(np.radians(la[j]))), q.lat, q.lon)))
        same = kept(t, rad, name, j)
        a, b = np.searchsorted(ot, now - LIST_S - 900), np.searchsorted(ot, now - LIST_S, side="right")
        r = np.hypot(*km_to(ola[a:b], olo[a:b], q.lat, q.lon))
        near = np.flatnonzero((r <= 150) & (r > 10)) + a
        line = fitted(t[same], la[same], lo[same], t[j], 0, 1801)
        # The mean of the line and the list's own motion foretells the next places best.
        V = ((line[0] + u[j]) / 2, (line[1] + v[j]) / 2) if line else (u[j], v[j])
        if len(near) >= 5:
            W = np.median(ou[near]), np.median(ov[near])
        else:
            W = None
        if W and np.hypot(*W) >= 3:
            w = np.hypot(*W)
            E, N = W[0] / w, W[1] / w
            if line:
                x["right"], x["along"] = (V[0] - W[0]) * N - (V[1] - W[1]) * E, (V[0] - W[0]) * E + (V[1] - W[1]) * N
            new, old = fitted(t[same], la[same], lo[same], t[j], 0, 1201), fitted(t[same], la[same], lo[same], t[j], 1200, 3601)
            if new and old:
                x["right_more"] = (new[0] - old[0]) * N - (new[1] - old[1]) * E
        else:
            w = np.hypot(q.east, q.north)
            E, N, W = (q.east / w, q.north / w, (q.east, q.north)) if w > 1 else (0.0, 1.0, (0.0, 0.0))
        # The newest picture that was there, and the six before it, each around the storm's place then.
        s = int(now // STEP)
        while s > now // STEP - 3 and not (s in P.at and P.at[s][1] <= now):
            s -= 1
        views, wide = [], None
        if s in P.at and P.at[s][1] <= now:
            for k in range(s - FRAMES + 1, s + 1):
                if k not in P.at or P.at[k][1] > now or not os.path.exists(f"{pics}/{k}.npy.gz"):
                    views.append(None)
                    continue
                tp = P.at[k][0]
                i = np.arange(j + 1)
                if tp > t[j]:
                    pla, plo = la[j] + v[j] * (tp - t[j]) / 1000 / KM, lo[j] + u[j] * (tp - t[j]) / 1000 / (KM * np.cos(np.radians(la[j])))
                elif tp >= t[0]:
                    pla, plo = np.interp(tp, t[i], la[i]), np.interp(tp, t[i], lo[i])
                else:
                    pla, plo = la[0] + v[0] * (tp - t[0]) / 1000 / KM, lo[0] + u[0] * (tp - t[0]) / 1000 / (KM * np.cos(np.radians(la[0])))
                g, f, r = P.view(k, pla, plo, E, N)
                views.append((cores(g), f, r))
                if k == s:
                    wide = (pla, plo)
        M = []
        if wide:
            push = [((W[0] - V[0]) * E + (W[1] - V[1]) * N) * STEP / 1000 / PX, ((W[0] - V[0]) * N - (W[1] - V[1]) * E) * STEP / 1000 / PX]
            m, f, r = views[-1]
            me = own(m, f, r)
            if me and all(z is not None for z in views[-4:]):
                k0 = next(i for i in range(len(views)) if all(z is not None for z in views[i:]))
                M = meetings(views[k0:], push)
                M = [(z[0] + k0, *z[1:]) for z in M]
                x["met"], x["met_size"] = float(bool(M)), np.log1p(sum(z[1] for z in M))
                x["meets"] = soon(m, me, f, r, views[-2], push)
                if M:
                    x["met_side"] = max(M, key=lambda z: z[1])[2]
            g, f, r = P.view(s, *wide, E, N, 100)
            z, ang = np.hypot(f, r), np.degrees(np.arctan2(r, f))
            x["crowd"] = (g[(z > 15) & (z <= 60)] >= 40).mean()
            x["inflow"] = (g[(z > 12) & (z <= 50) & (ang >= 0) & (ang <= 120)] >= 30).mean()
            c = (g >= CORE) & (z > 15) & (z <= 100)
            a, b = (c & (r > np.abs(f))).sum(), (c & (-r > np.abs(f))).sum()
            x["end"] = (a - b) / (a + b + 25)  # 25 points (100 km2) of nothing keep a few specks from deciding
        out.append(x)
        seen.append(dict(step=s, views=views, M=M, E=E, N=N) if keep else None)
    n = n.sort_values("k").reset_index(drop=True)
    z = pd.concat([n, pd.DataFrame(out, columns=[*NAMES, "off"])], axis=1)
    return (z, seen) if keep else z


def one(a):
    *b, out = a
    f = f"{out}/{b[1]}.parquet"
    if not os.path.exists(f):
        day(b).to_parquet(f + ".part")
        os.rename(f + ".part", f)
    return b[1]


if __name__ == "__main__":
    table, days, lists, pics, out = sys.argv[1:6]
    os.makedirs(out, exist_ok=True)
    with Pool(int(sys.argv[6]) if len(sys.argv) > 6 else 4) as p:
        for d in p.imap_unordered(one, [(table, d, lists, pics, out) for d in open(days).read().split()]):
            print(d, flush=True)
