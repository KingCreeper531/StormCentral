"""
Places, the storms with large hail that pass them, and the next one.   python visits.py <folder> <year>…   ->  <folder>/visits-<year>.parquet
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE + "/../hail-size")
import table as T  # noqa: E402

KM, NEAR, APART, JOIN, HOURS, LARGE = T.KM, 10.0, 20.0, 600, 3, 1.0
km = lambda a, o, b, p: np.hypot((a - b) * KM, (o - p) * KM * np.cos(np.radians((a + b) / 2)))


def places(folder):
    p = pd.read_csv(f"{folder}/people.txt", encoding="utf-8-sig")
    tree, n = cKDTree(T.xyz(p.LATITUDE.to_numpy(float), p.LONGITUDE.to_numpy(float))), p.POPULATION.to_numpy(float)
    la, lo = [x.ravel() for x in np.meshgrid(np.arange(24.6, 49.41, 0.2), np.arange(-124.75, -66.9, 0.25), indexing="ij")]
    q = T.xyz(la, lo)
    who = np.array([n[i].sum() for i in tree.query_ball_point(q, NEAR)])
    d, _ = T.TREE.query(q)
    ok = (who >= 1000) & (d >= 10) & (d <= 190)
    return pd.DataFrame(dict(lat=la[ok], lon=lo[ok], people=who[ok], km=d[ok]))


class Storms:
    """The cells of a day as storms that move from scan to scan."""

    def __init__(s, c):
        c = c.sort_values(["radar", "id", "t"], kind="stable").reset_index(drop=True)
        s.la, s.lo, s.t, s.size = c.lat.to_numpy(), c.lon.to_numpy(), c.t.to_numpy(), c["size"].to_numpy(float)
        same = (c.radar == c.radar.shift()).to_numpy() & (c.id == c.id.shift()).to_numpy()
        jump = km(s.la, s.lo, np.r_[s.la[:1], s.la[:-1]], np.r_[s.lo[:1], s.lo[:-1]])
        new = ~same | (np.diff(s.t, prepend=s.t[0]) > 900) | (jump > 15)
        new[0] = True
        s.k = np.cumsum(new) - 1
        s.a = np.flatnonzero(new)
        s.b = np.r_[s.a[1:], len(c)]
        s.t0, s.t1 = s.t[s.a], s.t[s.b - 1]
        s.top = np.maximum.reduceat(s.size, s.a)
        s.radar = c.radar.to_numpy()

    def at(s, j, w):
        """Where storm j is at the times w; after its last scan on the course of its last four."""
        i = slice(s.a[j], s.b[j])
        t, la, lo = s.t[i], s.la[i], s.lo[i]
        w = np.asarray(w, float)
        x, y = np.interp(w, t, la), np.interp(w, t, lo)
        late = w > t[-1]
        if late.any() and len(t) > 1:
            n = max(0, len(t) - 4)
            f = (w[late] - t[-1]) / (t[-1] - t[n])
            x[late], y[late] = la[-1] + f * (la[-1] - la[n]), lo[-1] + f * (lo[-1] - lo[n])
        return x, y


def passages(s, tree, large=LARGE):
    """(place, storm, comes, goes, size, whether it's still listed after it went)"""
    out = []
    for j in np.flatnonzero(s.top >= large):
        w = np.arange(s.t0[j], s.t1[j] + 1, 60.0)
        near = tree.query_ball_point(T.xyz(*s.at(j, w)), NEAR)
        n = np.array([len(x) for x in near])
        if not n.any():
            continue
        p, m = np.concatenate([np.asarray(x, int) for x in near if x]), np.repeat(np.arange(len(w)), n)
        o = np.lexsort((m, p))
        p, m = p[o], m[o]
        cut = np.flatnonzero(np.r_[True, (np.diff(p) != 0) | (np.diff(m) > 1)])
        end = np.r_[cut[1:], len(p)] - 1
        t, z = s.t[s.a[j]:s.b[j]], s.size[s.a[j]:s.b[j]]
        for x, y in zip(cut, end):
            c, g = w[m[x]], w[m[y]]
            i = (t >= c) & (t <= g)
            if i.any() and z[i].max() >= large:
                out.append((p[x], j, c, g, z[i].max(), t[-1] > g))
    return pd.DataFrame(out, columns=["place", "storm", "comes", "goes", "size", "listed"])


def shape(s, j, when):
    """alone, line or group; and how many others are near."""
    i = np.flatnonzero((s.t > when - 600) & (s.t <= when))
    i = i[np.r_[s.k[i][1:] != s.k[i][:-1], True]] if len(i) else i  # the last scan of each storm
    i = i[s.k[i] != j]
    a, o = [float(x[0]) for x in s.at(j, [when])]
    d = km(s.la[i], s.lo[i], a, o)
    n50, i = int((d <= 50).sum()), i[d <= 100]
    if n50 < 2:
        return "alone", n50, len(i)
    if len(i) >= 4:
        x = np.c_[np.r_[s.la[i], a] * KM, np.r_[s.lo[i], o] * KM * np.cos(np.radians(a))]
        e = np.sqrt(np.maximum(np.linalg.eigvalsh(np.cov(x.T)), 1e-6))
        if e[1] >= 3 * e[0]:
            return "line", n50, len(i)
    return "group", n50, len(i)


def day(a):
    d, c, begin = a
    s = Storms(c)
    q = passages(s, PLACES[1]).sort_values(["place", "comes"], kind="stable")
    if not len(q):
        return pd.DataFrame()
    out, by = [], {}
    for p, g in q.groupby("place", sort=False):
        r = list(g.itertuples(index=False))
        by[p] = r
        i = 0
        while i < len(r):
            m = [r[i]]
            while i + 1 < len(r) and r[i + 1].comes < max(x.goes for x in m) + JOIN:
                i += 1
                m.append(r[i])
            i += 1
            last = max(m, key=lambda x: x.goes)
            end = last.goes
            if not begin <= end < begin + 86400:
                continue
            mine, nxt, big, same = {x.storm for x in m}, None, None, 0
            for x in r[i:]:
                if x.comes > end + HOURS * 3600:
                    break
                e, f = s.at(x.storm, [x.comes])
                if x.storm in mine or any(km(e, f, *s.at(j, [x.comes]))[0] < APART for j in mine):
                    same += 1
                    continue
                nxt = nxt or x
                big = big or (x if x.size >= 1.5 else None)
            kind, n50, n100 = shape(s, last.storm, end)
            there = nxt is not None and s.t0[nxt.storm] <= end
            far = float(km(*s.at(nxt.storm, [end]), PLACES[0].lat[p], PLACES[0].lon[p])[0]) if there else np.nan
            out.append((d, p, last.storm, m[0].comes, end, max(x.size for x in m), last.listed, kind, n50, n100, (nxt.comes - end) / 60 if nxt else np.nan, nxt.size if nxt else np.nan, (big.comes - end) / 60 if big else np.nan, there, far, same))
    o = pd.DataFrame(out, columns=["day", "place", "storm", "comes", "end", "size", "listed", "kind", "n50", "n100", "wait", "next_size", "wait15", "there", "far", "same"])
    if not len(o):
        return o
    # The fake test: the ends dealt out again among the day's places, with and without the place's own first visit.
    e = np.random.default_rng(int(begin) // 86400).permutation(o.end.to_numpy())
    for n, own in (("fake", True), ("fake_other", False)):
        o[n] = [next(((x.comes - w) / 60 for x in by[p] if w < x.comes <= w + HOURS * 3600 and (own or not a <= x.comes <= b)), np.nan) for p, w, a, b in zip(o.place, e, o.comes, o.end)]
    return o


def jobs(c, days, hours):
    c = c.sort_values("t", kind="stable").reset_index(drop=True)
    for d in days:
        b = (pd.Timestamp(d) - pd.Timestamp(0)).total_seconds() + 43200
        i, j = np.searchsorted(c.t, [b - 3600, b + 86400 + hours * 3600])
        if j > i:
            yield d, c.iloc[i:j], b


def days(year):
    x = [open(f"{HERE}/../hail-size/days-{h}.txt").read().split() for h in ("first", "second")]
    return sorted(d for d in x[0] + x[1] if d[:4] == year and d[5:] != "12-31")


if __name__ == "__main__":
    folder, *ys = sys.argv[1:]
    P = places(folder)
    P.to_parquet(f"{folder}/places.parquet")
    PLACES = (P, cKDTree(T.xyz(P.lat.to_numpy(), P.lon.to_numpy())))
    print(len(P), "places")
    for y in ys:
        with Pool(4) as p:
            got = p.map(day, list(jobs(T.cells(folder, y), days(y), HOURS + 1)), chunksize=4)
        o = pd.concat([g for g in got if len(g)], ignore_index=True)
        o.to_parquet(f"{folder}/visits-{y}.parquet")
        print(y, len(got), "days,", len(o), "visits,", int(o.listed.sum()), "still listed afterwards", flush=True)
