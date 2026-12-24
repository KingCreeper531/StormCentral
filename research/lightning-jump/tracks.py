"""Storm by storm, every two minutes: how many flashes, and the published 2-sigma jump.

Output data/trk/DAY.parquet: one row per storm object and file.
The rule (Schultz and others 2009, 2011), unchanged: flashes per minute as two-minute means; the change from one mean
to the next; a jump is a change larger than twice the standard deviation of the five changes before it, at more than 10 flashes
a minute. It ends when the change is no longer above zero; jumps less than 6 minutes apart are one.
"""
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd
import shapely

HERE = os.path.dirname(os.path.abspath(__file__))
PART = {d["day"]: d["part"] for d in json.load(open(f"{HERE}/days.json"))["days"]}
REACH = 8.0  # km around a storm's outline: one pixel of the lightning mapper
STEP = 120


def lcc(lat, lon):
    """km on a cone that touches at 33 and 45 degrees north (scale off by at most 2% over the lower 48)."""
    r = np.radians
    t = lambda p: np.tan(np.pi / 4 + r(p) / 2)
    n = np.log(np.cos(r(33)) / np.cos(r(45))) / np.log(t(45) / t(33))
    f = np.cos(r(33)) * t(33) ** n / n * 6371.0
    rho = f / t(np.asarray(lat, float)) ** n
    a = n * r(np.asarray(lon, float) + 96)
    return rho * np.sin(a), f / t(39) ** n - rho * np.cos(a)


def outlines(o):
    n = np.array([len(x) for x in o.x])
    X, Y = lcc(np.concatenate(o.y.values), np.concatenate(o.x.values))
    out, at = [], 0
    for k in n:
        out.append(shapely.Polygon(np.c_[X[at : at + k], Y[at : at + k]]) if k >= 4 else shapely.Point(X[at], Y[at]).buffer(2))
        at += k
    return shapely.make_valid(np.array(out, object))


def count(o, f, shapes, reach=REACH):
    """Flashes of the two minutes up to each file, each given to the nearest outline within reach."""
    n = np.zeros(len(o))
    X, Y = lcc(f.lat.values, f.lon.values)
    ft = f.t.values
    ts = o.t.values
    for t in np.unique(ts):
        i = np.flatnonzero(ts == t)
        a, b = np.searchsorted(ft, [t - STEP, t])
        if a == b:
            continue
        tree = shapely.STRtree(shapes[i])
        p, s = tree.query_nearest(shapely.points(X[a:b], Y[a:b]), max_distance=reach, all_matches=False)
        n[i] += np.bincount(s, minlength=len(i))
    return n


def gaps(ts, ft):
    """Which two-minute steps lack a satellite file. A file covers 20 seconds. If none of its flashes is there, anywhere over the lower 48,
    while the files of the 10 minutes around bring 5 or more on average, the file is missing (or can't be read)."""
    if not len(ft):
        return np.ones(len(ts), bool)
    a = int(ts.min() // 20) - 60
    n = np.bincount(np.clip((ft // 20).astype(int) - a, 0, None), minlength=int(ts.max() // 20) - a + 60).astype(float)
    n[0] = 0
    around = np.convolve(n, np.ones(31), "same") / 30
    lost = np.r_[0, np.cumsum((n == 0) & (around >= 5))]
    i, j = ((ts - STEP) // 20).astype(int) - a, np.ceil(ts / 20).astype(int) - a
    return lost[j] > lost[i]


def parents(o, shapes):
    """The tracker often gives a storm a new number. A new one that lies at least half on a storm of the file before goes on with that storm's past."""
    st, ids = o.step.values, o.id.values
    first = o.groupby("id").step.min()
    out = {}
    at = {k: v for k, v in o.groupby("step").indices.items()}
    for k, ix in at.items():
        new = ix[first.loc[ids[ix]].values == k]
        old = next((at[k - j] for j in (1, 2) if k - j in at), None)
        if old is None or not len(new):
            continue
        old = old[ids[old] != -1]
        tree = shapely.STRtree(shapes[old])
        a, b = tree.query(shapes[new], predicate="intersects")
        if len(a):
            c = shapely.area(shapely.intersection(shapes[new][a], shapes[old][b])) / shapely.area(shapes[new][a])
            for j in np.argsort(c):
                if c[j] >= 0.5:
                    out[ids[new[a[j]]]] = ids[old[b[j]]]
    return out


def chain(i, par):
    out = [i]
    while out[-1] in par and par[out[-1]] not in out:
        out.append(par[out[-1]])
    return out


def past(i, par, ix, step):
    """Row numbers of a storm with the past it took over, in time order."""
    rows, before = [], np.inf
    for j in chain(i, par):
        r = ix[j][step[ix[j]] < before]
        if len(r):
            rows.append(r)
            before = step[r[0]]
    return np.concatenate(rows[::-1])


def jump(rate, step, sigma=2.0, floor=10.0):
    """For one storm: judged (enough history), start of a jump, inside a jump, size of the change in sigmas. Steps are 2-min numbers."""
    m = len(rate)
    judged, start, inside, sig = np.zeros(m, bool), np.zeros(m, bool), np.zeros(m, bool), np.full(m, np.nan)
    d = np.full(m, np.nan)
    d[1:] = np.where(np.diff(step) == 1, np.diff(rate) / 2, np.nan)
    on, last = False, -99
    for i in range(6, m):
        h = d[i - 5 : i]
        if np.isnan(d[i]) or np.isnan(h).any():
            on = False
            continue
        judged[i] = True
        s = h.std(ddof=1)
        sig[i] = d[i] / s if s > 0 else (np.inf if d[i] > 0 else 0)
        if on and d[i] <= 0:
            on = False
        if d[i] > sigma * s and d[i] > 0 and rate[i] > floor:
            if not on:
                start[i] = step[i] - last > 3
            on = True
        if on:
            inside[i] = True
            last = step[i]
    return judged, start, inside, sig


def day(name):
    out = f"{HERE}/data/trk/{name}.parquet"
    if os.path.exists(out):
        return
    o = pd.read_parquet(f"{HERE}/data/obj/{name}.parquet")
    f = pd.read_parquet(f"{HERE}/data/glm/{name}.parquet").dropna(subset=["t"])
    o = o[o.x.map(len) > 0].reset_index(drop=True)
    if not len(o):
        return
    shapes = outlines(o)
    o["n"] = count(o, f, shapes)
    # Hours without a download have no count at all, not a zero.
    have = np.unique(f.t.values // 600).astype(int)
    o.loc[~np.isin(((o.t.values - 60) // 600).astype(int), have), "n"] = np.nan
    # A step with a satellite file missing would show too few flashes, and the next one a false jump: no count either.
    o["lost"] = gaps(o.t.values.astype(float), f.t.values)
    o.loc[o.lost, "n"] = np.nan
    c = shapely.centroid(shapes)
    o["cx"], o["cy"], o["area"] = shapely.get_x(c), shapely.get_y(c), shapely.area(shapes)
    o["lat"] = [float(np.mean(y)) for y in o.y]
    o["lon"] = [float(np.mean(x)) for x in o.x]
    o["wkb"] = shapely.to_wkb(shapely.simplify(shapes, 0.5))
    o["step"] = (o.t // STEP).astype(int)
    par = parents(o, shapes)
    o["parent"] = o.id.map(par).fillna(-1)
    o = o.drop(columns=["x", "y"]).sort_values(["id", "step"]).drop_duplicates(["id", "step"]).reset_index(drop=True)
    cols = {k: np.zeros(len(o), bool) for k in ("judged", "start", "inside")} | {"sig": np.full(len(o), np.nan)}
    ix, step, n = o.groupby("id").indices, o.step.values, o.n.values / 2
    for i, own in ix.items():
        a = past(i, par, ix, step)
        for k, v in zip(cols, jump(n[a], step[a])):
            cols[k][own] = v[-len(own) :]
    for k, v in cols.items():
        o[k] = v
    os.makedirs(f"{HERE}/data/trk", exist_ok=True)
    o.to_parquet(out, compression="zstd")


def allowed(name):
    """Closed days may be downloaded, but nothing is calculated from them before the final rules were read (OPENED.md)."""
    return os.path.exists(f"{HERE}/OPENED.md") or PART[name] == "open"


if __name__ == "__main__":
    names = sys.argv[1:] or sorted(f[:10] for f in os.listdir(f"{HERE}/data/glm") if f.endswith(".parquet"))
    names = [n for n in names if allowed(n)]
    with ProcessPoolExecutor(2) as ex:
        list(ex.map(day, names))
