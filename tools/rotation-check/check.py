"""
The rotation near the ground at every storm ProbTor or TVS says something about (RULES.md).

  python check.py scans <judge work folder> <days.txt> <out folder> [processes]     reads the radar, one table a day
  python check.py said <judge work folder> <days.txt> <out folder> <level> <said.csv> [probtor_listed|tvs] [low|all]
                                                                                    the rows that pass, for the judge

Needs ../storm-twins (level2.py, look.py, follow.py) and, from branch tornado-look-test, ../tornado-look on the path.
"""
import datetime as dt
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import follow as F
import level2 as L
import look as K
from storms import RADARS
from truth import km

LOWEST = 15  # rows of ProbTor below this (%) can't matter for a mark at 30 or for the judge's line at the same number of marks
OLD_S, LATE_S, MOST_KM, REACH_KM = 600, 45, 150, 7
SITES = sorted(RADARS)
SL = np.array([RADARS[s] for s in SITES], float)
UTC = dt.timezone.utc


def rows_of(work, day):
    d = pd.read_parquet(f"{work}/said/{day}.parquet")
    return d[((d.source == "probtor_listed") & (d.score >= LOWEST)) | (d.source == "tvs")].sort_values("t")


def radar_for(lat, lon, t):
    """The nearest radar within 150 km that began a volume in the 10 minutes before, and its volumes then."""
    far = km(SL[:, 0], SL[:, 1], lat, lon)
    for i in np.argsort(far)[:4]:
        if far[i] > MOST_KM:
            break
        v = {}
        for d in {dt.datetime.fromtimestamp(t - q, UTC).date() for q in (OLD_S + 600, 0)}:
            v |= F.volumes(SITES[i], d)
        ks = [k for k in v if t - OLD_S - 600 <= k <= t]
        if any(k >= t - OLD_S for k in ks):
            return SITES[i], float(far[i]), {k: v[k] for k in ks}
    return None, np.nan, {}


_kept, _unpack = {}, L._unpack


def _once(buf, at):
    """A record is unpacked once for all storms of a volume."""
    if at not in _kept:
        _kept[at] = _unpack(buf, at)
    return _kept[at]


L._unpack = _once


def volume(a):
    """One volume for all storms that need it: [(storm, end of the cut, rotation, km from the radar)]."""
    site, key, asks = a
    out = []
    _kept.clear()
    try:
        buf = L.fetch(key)
        for name, t, lat, lon, u, v in asks:
            x, y = F.xy(site, lat, lon)
            x, y = x - u * 300 / 1000, y - v * 300 / 1000  # about where it was in the middle of the last 10 minutes
            far = np.hypot(x, y)
            half = np.degrees(np.arcsin(min(0.99, K.HALF_KM / max(far, K.HALF_KM * 1.02))))
            for c in L.volume(buf, np.degrees(np.arctan2(x, y)) % 360, half, want=("REF", "VEL"), top=20):
                if "VEL" not in c or L.height(far, c["el"]) > 8:
                    continue
                x, y = F.xy(site, lat, lon)
                w = c["t"] - t
                r = K.rotation(c, x + u * w / 1000, y + v * w / 1000, REACH_KM)
                out.append((name, site, c["t"], c["end"], r[0]["vrot"] if r else np.nan, float(np.hypot(x, y)), c["el"]))
    except Exception as e:  # one broken file mustn't stop the rest; its storms count as unread
        out.append(("", site, 0.0, 0.0, np.nan, np.nan, np.nan))
        print(key, type(e).__name__, e, flush=True)
    return out


def scans(work, day, out, pool):
    o = f"{out}/{day}.parquet"
    if os.path.exists(o):
        return
    d, need = rows_of(work, day), {}
    for name, g in d.groupby("id"):
        asked = set()
        for r in g.itertuples():
            site, _, v = radar_for(r.lat, r.lon, r.t)
            for k, key in v.items():
                if k not in asked:
                    asked.add(k)
                    need.setdefault((site, key), []).append((name, r.t, r.lat, r.lon, r.east, r.north))
    got = [x for p in pool.imap_unordered(volume, [(s, k, a) for (s, k), a in need.items()], chunksize=2) for x in p]
    s = pd.DataFrame(got, columns=["id", "site", "t", "end", "vrot", "far", "el"])
    s.to_parquet(o + ".part")
    os.rename(o + ".part", o)
    print(day, "rows", len(d), "storms", d.id.nunique(), "volumes", len(need), "cuts", len(s), flush=True)


def values(work, day, out, heights="low"):
    """Each row with the highest rotation of the scans that counted then (NaN: none could be read)."""
    d, s = rows_of(work, day).copy(), pd.read_parquet(f"{out}/{day}.parquet")
    s = s[s.vrot.notna() & ((s.el < 0.75) | (heights == "all"))]
    by = {k: g for k, g in s.groupby("id")}
    val, far = [], []
    for r in d.itertuples():
        g = by.get(r.id)
        ok = None if g is None else (g.end + LATE_S <= r.t) & (g.t >= r.t - OLD_S)
        val.append(g.vrot[ok].max() if ok is not None and ok.any() else np.nan)
        far.append(g.far[ok].iloc[-1] if ok is not None and ok.any() else np.nan)
    d["rotation"], d["far"], d["day"] = val, far, day
    return d


if __name__ == "__main__":
    what, work, listed, out, *a = sys.argv[1:]
    days = open(listed).read().split()
    if what == "scans":
        os.makedirs(out, exist_ok=True)
        with Pool(int(a[0]) if a else 4) as p:
            for day in days:
                if os.path.exists(f"{work}/said/{day}.json"):
                    scans(work, day, out, p)
    else:
        level, to, source = float(a[0]), a[1], a[2] if len(a) > 2 else "probtor_listed"
        d = pd.concat([values(work, x, out, a[3] if len(a) > 3 else "low") for x in days])
        d = d[d.source == source]
        d = d[d.rotation.isna() | (d.rotation >= level)]
        d[["day", "t", "lat", "lon", "east", "north", "score", "id"]].to_csv(to, index=False)
        print(len(d), "rows,", int(d.rotation.isna().sum()), "of them without a scan")
