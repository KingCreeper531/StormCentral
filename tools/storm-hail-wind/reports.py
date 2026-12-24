"""
Hail and wind reports (NOAA Storm Events), and which storm brought each of them.

Storms are ProbSevere's outlines, followed by tornado-look/v2/objects.py. A report belongs to the storm whose outline was nearest
to it at its minute, up to NEAR_KM away. A storm whose number ended less than FOLLOW_S before is moved on with its last motion and
gets the report as well: numbers often change while the storm goes on, and a chance given before that was right.
"""
import functools
import os
import pickle
import sys

import numpy as np
import pandas as pd
import shapely

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "../tornado-look/v2"), os.path.join(HERE, "../tornado-look")]
import objects as O  # noqa: E402
import truth  # noqa: E402

NEAR_KM, FOLLOW_S = 5, 60 * 60
YEARS = range(2021, 2026)
INCH, KNOTS = 1.0, 50


def free():
    """Days that may be opened: free ones that are neither compare days nor closed."""
    read = lambda f: set(open(os.path.join(HERE, "..", f)).read().split())
    return read("tornado-proof/free-days.txt") - read("tornado-proof/compare-days.txt") - read("tornado-early/closed-days.txt")


def allowed(days):
    """Stops unless every day may be opened. Only the keeper of the days sets FINAL=1, for the final test."""
    shut = [d for d in days if d not in free()]
    if shut and os.environ.get("FINAL") != "1":
        raise SystemExit(f"{len(shut)} of these days may not be opened: {shut[:3]}")


def events(files):
    """Hail and wind entries of Storm Events' yearly files, in order of time."""
    use = ["EVENT_ID", "STATE", "EVENT_TYPE", "BEGIN_DATE_TIME", "END_DATE_TIME", "CZ_TIMEZONE", "MAGNITUDE", "MAGNITUDE_TYPE", "SOURCE", "BEGIN_LAT", "BEGIN_LON", "END_LAT", "END_LON"]
    parts = []
    for f in files:
        d = pd.read_csv(f, dtype=str, usecols=use)
        d = d[d.EVENT_TYPE.isin(["Hail", "Thunderstorm Wind"]) & ~d.STATE.isin(truth.OUTSIDE)].dropna(subset=["BEGIN_LAT", "BEGIN_LON"])
        parts.append(d)
    d = pd.concat(parts, ignore_index=True)
    when = lambda c: np.array([truth._seconds(a, b) for a, b in zip(d[c], d.CZ_TIMEZONE)])
    q = pd.DataFrame({
        "t0": when("BEGIN_DATE_TIME"), "t1": when("END_DATE_TIME"), "lat": d.BEGIN_LAT.astype(float), "lon": d.BEGIN_LON.astype(float),
        "kind": np.where(d.EVENT_TYPE == "Hail", "hail", "wind"), "size": d.MAGNITUDE.astype(float).fillna(0),
        "measured": d.MAGNITUDE_TYPE.isin(["MG", "MS"]), "source": d.SOURCE.fillna(""), "id": d.EVENT_ID,
    })  # fmt: skip
    q = q.sort_values("t0", kind="stable").reset_index(drop=True)
    return q


def reports(work, years=YEARS, every=False):
    """
    One row per report in the 48 states: t0, t1, lat, lon, kind (hail, wind), size (inches or knots), measured, source.
    Only free days are kept. The first hour of a day that isn't free is missing for the last storms of the day before it: at 12 UTC
    that is next to nothing, and the same for everybody who is compared. every=True keeps all days: only for years before 2021, when
    nothing was closed.
    """
    if every and max(years) > 2020:
        raise ValueError("closed days would be opened")
    f = f"{work}/reports-{min(years)}-{max(years)}.pkl"
    if os.path.exists(f):
        return pd.read_pickle(f)
    q = events([f"{work}/events/{y}.csv.gz" for y in years])
    q["day"] = [O.day_of(t) for t in q.t0]
    q = q if every else q[q.day.isin(free())].reset_index(drop=True)
    q.to_pickle(f)
    return q


# What counts. A wind entry is either 58 mph (50 knots) and more or damage: that is NOAA's own rule for listing it.
KINDS = {
    "hail1": lambda q: (q.kind == "hail") & (q["size"] >= 1),
    "hail2": lambda q: (q.kind == "hail") & (q["size"] >= 2),
    "wind": lambda q: q.kind == "wind",
    "hail175": lambda q: (q.kind == "hail") & (q["size"] >= 1.75),
    "gust": lambda q: (q.kind == "wind") & q.measured & (q["size"] >= KNOTS),
}


@functools.lru_cache(maxsize=1)
def people():
    """Where people live: the middles of the 2020 census tracts and their people."""
    q = pd.read_csv(os.environ["PEOPLE"], encoding="utf-8-sig")
    return q.LATITUDE.to_numpy(float), q.LONGITUDE.to_numpy(float), q.POPULATION.to_numpy(float)


def shapes(ring):
    out = []
    for r in ring:
        r = np.asarray(r, float).reshape(-1, 2) / 100
        out.append(shapely.Polygon(r) if len(r) > 3 else shapely.Point(r[0]))
    return np.array(out, object)


def owners(D, q, near_km=NEAR_KM):
    """For each report (rows of q): the storms it belongs to → list of (row of q, track, km to the outline). D: objects.Day."""
    d, out = D.d, []
    if not len(D.first) or not len(q):
        return out
    t0, t1, shape = d["t"][D.first], d["t"][D.last], shapes(D.ring)
    for n, r in enumerate(q.itertuples()):
        cos = np.cos(np.radians(r.lat))
        found = []
        for k in np.flatnonzero((t0 <= r.t0 + 60) & (t1 >= r.t0 - FOLLOW_S)):
            s = slice(D.first[k], D.last[k] + 1)
            i = D.first[k] + min(np.searchsorted(d["t"][s], r.t0), D.last[k] - D.first[k])
            if i > D.first[k] and abs(d["t"][i - 1] - r.t0) < abs(d["t"][i] - r.t0):
                i -= 1
            w = (r.t0 - d["t"][i]) / 1000
            alive = r.t0 <= t1[k] + 120
            e, m = np.nan_to_num(d["east"][i]) * w, -np.nan_to_num(d["south"][i]) * w
            y, x = (r.lat - d["lat"][i]) * 111.195 - m, (r.lon - d["lon"][i]) * 111.195 * cos - e
            if np.hypot(x, y) > near_km + d["long"][i] * 1.5 + 10:
                continue
            p = shapely.Point((r.lon - e / 111.195 / cos) * cos, r.lat - m / 111.195)
            km = 111.195 * shapely.distance(shapely.transform(shape[i], lambda z: z * [cos, 1]), p)
            if km <= near_km:
                found.append((alive, km, np.hypot(x, y), int(k)))
        live = sorted(f[1:] for f in found if f[0])
        out += [(n, live[0][2], live[0][0])] if live else []
        out += [(n, f[3], f[1]) for f in found if not f[0]]
    return out


if __name__ == "__main__":  # python reports.py <work>: how many there are
    q = reports(sys.argv[1])
    print(pd.DataFrame({k: f(q).groupby(q.t0.map(lambda t: pd.Timestamp(t, unit="s").year)).sum() for k, f in KINDS.items()}))
