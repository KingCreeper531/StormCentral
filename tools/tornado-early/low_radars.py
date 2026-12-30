"""
Versions 1 and 2 at radars that scan below their half degree first (LOW-RADARS.md). Nothing is learned or chosen.

  python low_radars.py angles <tools of tornado-together> <storms of tornado-tables> <out.csv>             the lowest angle of each radar on each used day; no outcome
  python low_radars.py count <tools of tornado-together> <storms of tornado-tables> <angles.csv> <work>    after the keeper's yes
"""
import collections
import datetime as dt
import math
import os
import struct
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd

what, tools, storms, table, *rest = sys.argv[1:]
sys.path[:0] = [f"{tools}/tornado-together"]
import rows  # noqa: E402  (sets the path)
import judge as J  # noqa: E402
import radar  # noqa: E402
from storms import RADARS  # noqa: E402

LOW, NEAR_KM, REGION_KM, WORKING_S = 0.44, 150, 400, 1200
LEVELS = {"version 1": ("one", 0.25), "version 2": ("line", 0.279)}
SITES = sorted(RADARS)
PLACE = np.array([RADARS[s] for s in SITES], float)
DAYS = rows.allowed(open(f"{tools}/tornado-together/counted/days.txt").read().split())
assert len(DAYS) == 232 and max(DAYS) < "2026"


def km(lat, lon):
    """Places × radars."""
    lat, lon = np.asarray(lat, float)[:, None], np.asarray(lon, float)[:, None]
    a, b = np.radians(lat), np.radians(PLACE[:, 0])
    h = np.sin((a - b) / 2) ** 2 + np.cos(a) * np.cos(b) * np.sin(np.radians(lon - PLACE[:, 1]) / 2) ** 2
    return 12742 * np.arcsin(np.sqrt(h))


def said():
    q = pd.read_parquet(f"{storms}/late-lists/as-counted.parquet")
    q["day"] = q.day.astype(str)
    q = q[q.day.isin(DAYS)].copy()
    q["t"] = (q.known - pd.Timestamp(0, tz="UTC")).dt.total_seconds()
    return J.at_tornado(q).reset_index(drop=True)


def pattern(site, key):
    """The angles of the volume's scan pattern (message 5), nothing else of the file."""
    for size in (99_999, 399_999):
        raw = radar.get(f"{radar.L2}/{key}", {"Range": f"bytes=0-{size}"}).content
        try:
            r, at = radar.unpack(raw)[0][0], 0
        except IndexError:
            continue
        while at + 28 <= len(r):
            words, kind = struct.unpack_from(">H", r, at + 12)[0], r[at + 15]
            if kind == 5 and (n := struct.unpack_from(">H", r, at + 34)[0]):
                return [struct.unpack_from(">H", r, at + 50 + i * 46)[0] * 360 / 65536 for i in range(n)]
            at += 12 + 2 * words if kind == 31 else 2432
    return []


def angles():
    """For each day and each radar within 150 km of a storm: the pattern of the volume nearest to its surest storm; and when it worked."""
    q = said()
    far = km(q.lat, q.lon)
    jobs = []
    for day, i in q.groupby("day").indices.items():
        for s in np.flatnonzero((far[i] <= NEAR_KM).any(0)):
            j = i[far[i, s] <= NEAR_KM]
            jobs.append((day, s, float(q.t.iloc[j[q.chance.iloc[j].to_numpy().argmax()]])))

    def one(a):
        day, s, t = a
        d, v = dt.date.fromisoformat(day), {}
        for k in (0, 1):
            v |= radar.volumes("K" + SITES[s], d + dt.timedelta(k))
        if not v:
            return day, SITES[s], t, np.nan, ""
        cuts = pattern(SITES[s], v[min(v, key=lambda x: abs(x - t))])
        b = J.prepare.run.begins(day)
        return day, SITES[s], t, min(cuts) if cuts else np.nan, " ".join(str(int((x - b) // 60)) for x in sorted(v) if b - 3600 <= x < b + 90000)

    with ThreadPoolExecutor(16) as ex:
        d = pd.DataFrame(ex.map(one, jobs), columns=["day", "radar", "t", "lowest", "volumes"])
    d.to_csv(table, index=False)
    ok = d[d.lowest.notna()].assign(low=lambda x: x.lowest < LOW, year=lambda x: x.day.str[:4])
    print(len(jobs), "radar days,", int(d.lowest.isna().sum()), "without an angle")
    print(ok.groupby("year").low.agg(["size", "sum"]))
    g = ok.groupby("radar").agg(days=("low", "size"), low=("low", "sum"), lowest=("lowest", "min"))
    first = ok[ok.low].groupby("radar").day.min()
    print(g[g.low > 0].assign(first_low=first).round(2).to_string())


class Radars:
    def __init__(self, table):
        d = pd.read_csv(table, dtype={"day": str, "radar": str}, keep_default_na=False)
        d["lowest"] = pd.to_numeric(d.lowest, errors="coerce")
        self.at, self.low = {}, {}
        for x in d.itertuples():
            if x.volumes and x.lowest == x.lowest:
                self.at[x.day, x.radar] = J.prepare.run.begins(x.day) + 60.0 * np.array(x.volumes.split(), float)
                self.low[x.day, x.radar] = x.lowest < LOW
        self.lows = collections.defaultdict(list)
        for (day, s), y in self.low.items():
            if y:
                self.lows[day].append(SITES.index(s))
        self.has = {s for _, s in self.low}
        changed = collections.defaultdict(lambda: [[], []])
        for (day, s), y in self.low.items():
            changed[s][y].append(day)
        self.turned = {s: min(b) for s, (a, b) in changed.items() if a and b and min(a) < min(b)}

    def groups(self, day, t, lat, lon):
        """low, region, usual (farther away) or none; the radar; its distance."""
        out = []
        for d, a, far in zip(day, t, km(lat, lon)):
            g = ("none", "", np.nan)
            for s in np.argsort(far)[:8]:
                n = SITES[s]
                if far[s] > NEAR_KM:
                    break
                if (d, n) in self.at and np.abs(self.at[d, n] - a).min() <= WORKING_S:
                    low = self.low[d, n]
                    near = any(km(PLACE[[s], 0], PLACE[[s], 1])[0, x] <= REGION_KM for x in self.lows[d])
                    g = ("low" if low else "region" if near else "usual", n, far[s])
                    break
            out.append(g)
        return out


def counted(name, level, truth, R, folder):
    import shapely

    q = pd.read_parquet(f"{folder}/{name}.parquet")
    q["day"] = q.day.astype(str)
    q = q[q.day.isin(DAYS)]
    m, t = [], []
    by = dict(tuple(q.groupby("day")))
    for day in DAYS:
        tor, war = truth.near(day)
        b, x, points, got = J.prepare.run.begins(day), J.table(by.get(day, q[:0])), J.path(tor), set()
        for i in J.marks(x, level):
            r, free = J.right(x, i, points), False
            if r:
                spots = [(x[2][i], x[1][i])] + [(tor[j]["lon"], tor[j]["lat"]) for j in r]
                free = not any(w["t0"] <= x[0][i] < w["t1"] and any(shapely.contains_xy(w["area"], *s) for s in spots) for w in war)
            got |= set(r)
            if b <= x[0][i] < b + 86400:
                m.append((day, x[0][i], x[1][i], x[2][i], bool(r), free))
        t += [(day, y["t0"], y["lat"], y["lon"], j in got) for j, y in enumerate(tor) if y["day"] == day]
    m = pd.DataFrame(m, columns=["day", "t", "lat", "lon", "right", "early"])
    t = pd.DataFrame(t, columns=["day", "t", "lat", "lon", "found"])
    for d in (m, t):
        d["group"], d["radar"], d["far"] = zip(*R.groups(d.day, d.t, d.lat, d.lon))
    return m, t


def compare(st, m, t, a, b, W):
    """a against b, each a mask for the three tables: values and the difference with its 99% range."""
    at = {d: k for k, d in enumerate(DAYS)}
    n = lambda d, k: np.bincount(d.day[k].map(at), minlength=len(DAYS)).astype(float) @ W if len(d[k]) else np.zeros(W.shape[1])
    out = []
    for what, x, y in (("marks per 100 storms", lambda g: n(m, g[1]), lambda g: n(st, g[0])), ("right of 100", lambda g: n(m, g[1] & m.right), lambda g: n(m, g[1])),
                       ("found of 100", lambda g: n(t, g[2] & t.found), lambda g: n(t, g[2])), ("early of 100 right", lambda g: n(m, g[1] & m.early), lambda g: n(m, g[1] & m.right))):
        with np.errstate(all="ignore"):
            p, q = 100 * x(a) / y(a), 100 * x(b) / y(b)
        lo, hi = np.nanpercentile((p - q)[1:], [0.5, 99.5])
        out.append(f"  {what:22s} {p[0]:6.1f} ({x(a)[0]:.0f} of {y(a)[0]:.0f})   {q[0]:6.1f} ({x(b)[0]:.0f} of {y(b)[0]:.0f})   {p[0] - q[0]:+6.1f} [{lo:+.1f} to {hi:+.1f}]")
    return "\n".join(out)


def dealt(d, y, g):
    """d's share of y, low minus region, and in how many of 100 dealings of the label among radars in their state it is as low."""
    d = d[g[0] | g[1]].assign(y=y, low=g[0])
    u = d.groupby(["radar", "low"]).y.agg(["sum", "size"]).reset_index()
    diff = lambda k: 100 * ((k @ u["sum"]) / (k @ u["size"]) - ((1 - k) @ u["sum"]) / ((1 - k) @ u["size"]))
    real = u.low.to_numpy(float)
    k = np.random.default_rng(1).permuted(np.tile(real, (10_000, 1)), axis=1)
    return f"{int(real.sum())} units low, {int((1 - real).sum())} same region; difference {diff(real[None])[0]:+.1f}, as low in {100 * (diff(k) <= diff(real[None])[0] + 1e-9).mean():.1f} of 100 dealings"


def count(work):
    import count as C

    J.DRAWS = 10_000
    R, truth = Radars(table), C.Truth(work)
    W = np.c_[np.ones(len(DAYS)), J.draws(DAYS)]
    q = said()
    st = q.sort_values("chance").groupby(["day", "storm"]).tail(1).reset_index(drop=True)  # each storm at its surest moment
    st["group"], st["radar"], st["far"] = zip(*R.groups(st.day, st.t, st.lat, st.lon))
    after = lambda d: d.radar.isin(R.turned) & (d.group == "low")
    before = lambda d: np.array([s in R.turned and g != "low" and x < R.turned[s] for s, g, x in zip(d.radar, d.group, d.day)], bool)
    print("changed on these days:", " ".join(f"{s} {d}" for s, d in sorted(R.turned.items())))
    for v, (name, level) in LEVELS.items():
        m, t = counted(name, level, truth, R, f"{tools}/tornado-together/counted")
        print(f"\n{v}, level {level}: {len(m)} marks, {m.right.sum()} right; {len(t)} tornadoes, {t.found.sum()} found")
        print("  groups, marks:", m.group.value_counts().to_dict(), " tornadoes:", t.group.value_counts().to_dict())
        print("  km to the radar, middle: low", round(m.far[m.group == "low"].median()), "region", round(m.far[m.group == "region"].median()))
        g = lambda k: tuple(d.group == k for d in (st, m, t))
        print("low, same region, difference [99%]")
        print(compare(st, m, t, g("low"), g("region"), W))
        for what, d, y in (("right", m, "right"), ("found", t, "found")):
            print(f"  labels dealt out, {what}:", dealt(d, d[y], (d.group == "low", d.group == "region")))
        print("only shown, no verdict: the same radars, low, before, difference [99%]")
        print(compare(st, m, t, *(tuple(f(d) for d in (st, m, t)) for f in (after, before)), W))
        k = m[m.group == "low"].groupby("radar").right.agg(["size", "sum"])
        print("  only output, nothing is said about a single radar; marks/right ones by low radar:", " ".join(f"{s} {a}/{b}" for s, a, b in k.itertuples()))
    looked(R)


def looked(R):
    """No outcome: is the network's value there, and how old is it."""
    q = pd.read_parquet(f"{storms}/newer-days.parquet", columns=["day", "known", "lat", "lon", "east", "north", "first6", "net", "net_age"])
    q["day"] = q.day.astype(str)
    q = q[q.day.isin(DAYS) & (q.first6 >= 0.0112)].copy()
    q["t"] = (q.known - pd.Timestamp(0, tz="UTC")).dt.total_seconds()
    q["group"], q["radar"], q["far"] = zip(*R.groups(q.day, q.t, q.lat, q.lon))
    print("\nrows the network should look at: with a value, of 100; its age in minutes (quarter, middle, three quarters)")
    for k, d in q.groupby("group"):
        print(f"  {k:7s} {len(d):7d} rows  {100 * d.net.notna().mean():5.1f}  {np.nanpercentile(d.net_age, [25, 50, 75]).round(1) if d.net_age.notna().any() else ''}")


if what == "angles":
    angles()
else:
    count(*rest)
