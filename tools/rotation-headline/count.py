"""
What becomes of the rotating storms that lead the app's page, and what a rule would lose.   RESULT.md says how it is counted.

  python count.py make <work> <list of days> <out folder>     one table of headlines and one of tornadoes a day

<work> holds lists/ (lists.py), warn/*.zip (tornado and severe thunderstorm warnings), events/<year>.csv.gz (Storm Events),
hurdat2.txt (NHC's best tracks). tables.py reads the result.
"""
import datetime as dt
import glob
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "../tornado-look"), os.path.join(HERE, "../tornado-low-wind")]
import days as D  # noqa: E402
import truth  # noqa: E402
from rules import RULES  # noqa: E402
from truth import km, moved  # noqa: E402

LIST_S, HOLDS, NEAR, BEFORE, AFTER = 450, 1800, 10, 300, 1800
CORRIDOR, PASS, HORIZON = 10, 16, 3600
SEEN = ["rank", "tvs", "dbz", "dbz_h", "top", "vil", "posh", "hail", "km", "kt"]
begins = lambda d: dt.datetime.fromisoformat(d + "T12:00+00:00").timestamp()


def reports(work, years):
    out = []
    for y in years:
        d = pd.read_csv(f"{work}/events/{y}.csv.gz", dtype=str, usecols=["EVENT_TYPE", "BEGIN_DATE_TIME", "CZ_TIMEZONE", "BEGIN_LAT", "BEGIN_LON"])
        d = d[d.EVENT_TYPE.isin(["Thunderstorm Wind", "Hail", "Marine Thunderstorm Wind", "Marine Hail"])].dropna()
        off = d.CZ_TIMEZONE.str.extract(r"(-?\d+)$")[0].astype(float)
        t = pd.to_datetime(d.BEGIN_DATE_TIME, format="%d-%b-%y %H:%M:%S", utc=True).astype("datetime64[s, UTC]").astype("int64") - off * 3600
        out.append(pd.DataFrame({"t": t, "lat": d.BEGIN_LAT.astype(float), "lon": d.BEGIN_LON.astype(float)}))
    return pd.concat(out).dropna().sort_values("t")


def warnings(work):
    import shapefile
    from shapely.geometry import shape

    sec = lambda s: int(dt.datetime.strptime(s, "%Y%m%d%H%M").replace(tzinfo=dt.timezone.utc).timestamp())
    got = {}
    for f in sorted(glob.glob(f"{work}/warn/*.zip")):
        r = shapefile.Reader(f)
        for rec, shp in zip(r.iterRecords(), r.iterShapes()):
            if rec["PHENOM"] in ("TO", "SV") and rec["SIG"] == "W" and shp.points:
                got[rec["WFO"], rec["VTEC_YR"], rec["PHENOM"], rec["ETN"]] = (sec(rec["ISSUED"]), sec(rec["EXPIRED"]), rec["PHENOM"], shape(shp.__geo_interface__).buffer(0))
    return sorted(got.values(), key=lambda w: w[0])


def tropical(work):
    rows = []
    for line in open(f"{work}/hurdat2.txt"):
        p = [x.strip() for x in line.split(",")]
        if len(p) > 10 and p[0][:4] >= "2020" and p[3] in ("TS", "HU", "SS"):
            t = dt.datetime.strptime(p[0] + p[1], "%Y%m%d%H%M").replace(tzinfo=dt.timezone.utc).timestamp()
            rows.append((t, float(p[4][:-1]), -float(p[5][:-1]) if p[5][-1] == "W" else float(p[5][:-1])))
    return np.array(rows)


def warned(war, t, lat, lon, kinds=("TO", "SV")):
    """Per moment and spot: is a warning in effect there? Loops over the warnings, which are few a day."""
    import shapely

    out = np.zeros(len(t), bool)
    for a, b, kind, area in war:
        if kind in kinds:
            k = np.flatnonzero((t >= a) & (t < b) & ~out)
            if len(k):
                out[k] = shapely.contains_xy(area, lon[k], lat[k])
    return out


def touched(war, kind, t, lat, lon):
    """Was a warning of this kind within 10 km of the spot at some moment from 5 minutes before to 30 after t?"""
    import shapely

    out = np.zeros(len(t), bool)
    for a, b, what, area in war:
        k = np.flatnonzero((t + AFTER >= a) & (t - BEFORE < b) & ~out) if what == kind else []
        for i in k:
            c = np.cos(np.radians(lat[i]))
            x, y, X, Y = area.bounds
            if x - 0.3 < lon[i] < X + 0.3 and y - 0.1 < lat[i] < Y + 0.1:
                g = shapely.transform(area, lambda z: (z - [lon[i], lat[i]]) * [111.195 * c, 111.195])
                out[i] = g.distance(shapely.Point(0, 0)) <= NEAR
    return out


def along(q, now, lat, lon):
    """Minutes until each cell reaches a spot, and how far to the side it passes: as cellEta() in the app."""
    w = now - q.t.to_numpy()
    e, n = q.east.to_numpy(), q.north.to_numpy()
    a, o = moved(q.lat.to_numpy(), q.lon.to_numpy(), e * w, n * w)
    y, x = (lat - a) * 111.195, (lon - o) * 111.195 * np.cos(np.radians((lat + a) / 2))
    v = np.maximum(np.hypot(e, n), 1e-9)
    return (x * e + y * n) / v / v, np.abs(x * n - y * e) / v


def headlines(lead, b, war, rep, tor, trops):
    """Headlines that these cells make, one at a time around a storm, and what became of them."""
    lead = lead.sort_values(["t", "radar", "sid"], kind="stable").reset_index(drop=True)
    # Headlines: one at a time around a storm.
    keep, going = [], []
    t, la, lo, e, n = (lead[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north"))
    for i in range(len(lead)):
        going = [j for j in going if t[i] - t[j] < HOLDS]
        if going:
            j = np.array(going)
            w = t[i] - t[j]
            y, x = moved(la[j], lo[j], e[j] * w, n[j] * w)
            if (km(y, x, la[i], lo[i]) <= NEAR).any():
                continue
        going.append(i)
        keep.append(i)
    h = lead.iloc[keep].reset_index(drop=True)
    h = h[(h.t + LIST_S >= b) & (h.t + LIST_S < b + 86400)].reset_index(drop=True)
    m, now = len(h), h.t.to_numpy(float) + LIST_S
    eta, side = h.eta.to_numpy(), h.side.to_numpy()
    v = np.maximum(np.hypot(h.east, h.north).to_numpy(), 1e-9)
    w = LIST_S + eta
    pa, po = moved(h.lat.to_numpy(), h.lon.to_numpy(), (h.east * w + h.north / v * side).to_numpy(), (h.north * w - h.east / v * side).to_numpy())
    h = h.assign(now=now, eta=eta / 60, plat=pa, plon=po, covered=warned(war, now, pa, po))
    ha, ho = moved(h.lat.to_numpy(), h.lon.to_numpy(), (h.east * LIST_S).to_numpy(), (h.north * LIST_S).to_numpy())
    for what, T, A, O in (("place", now + eta, pa, po), ("storm", now, None, None)):
        hit = np.zeros(m, bool)
        for x in tor:
            s = np.unique(np.r_[np.arange(x["t0"], x["t1"] + 1, 60), [z for p in x["pieces"] for z in p[:2]]]).astype(float)
            ta, to = truth.places(x, s)
            for z, y1, x1 in zip(s, ta, to):
                k = np.flatnonzero((z >= T - BEFORE) & (z <= T + AFTER) & ~hit)
                if len(k) and y1 == y1:
                    a1, o1 = (A[k], O[k]) if A is not None else moved(ha[k], ho[k], h.east.to_numpy()[k] * (z - now[k]), h.north.to_numpy()[k] * (z - now[k]))
                    hit[k] = km(a1, o1, y1, x1) <= NEAR
        h[f"{what}_tornado"] = hit
        sev = np.zeros(m, bool)
        for z, y1, x1 in rep.itertuples(index=False):
            k = np.flatnonzero((z >= T - BEFORE) & (z <= T + AFTER) & ~sev)
            if len(k):
                a1, o1 = (A[k], O[k]) if A is not None else moved(ha[k], ho[k], h.east.to_numpy()[k] * (z - now[k]), h.north.to_numpy()[k] * (z - now[k]))
                sev[k] = km(a1, o1, y1, x1) <= NEAR
        h[f"{what}_severe"] = sev
        A1, O1 = (A, O) if A is not None else (ha, ho)
        h[f"{what}_to"], h[f"{what}_sv"] = touched(war, "TO", T, A1, O1), touched(war, "SV", T, A1, O1)
    h["tropical"] = trops(now, ha, ho)
    return h


def one(a):
    work, day, out, war, rep, trop, tor, rules = a
    q = pd.read_parquet(f"{work}/lists/{day}.parquet")
    b = begins(day)
    speed = q.kt.fillna(0).to_numpy(float) * 0.000514444
    way = np.radians(q["from"].fillna(0).to_numpy(float))
    q = q.assign(east=-speed * np.sin(way), north=-speed * np.cos(way), day=day)
    # How long this cell has been listed with rotation without a gap of more than 12 minutes: scans up to now.
    q = q.sort_values(["radar", "sid", "t"], kind="stable").reset_index(drop=True)
    five = ((q["rank"] >= 5) | q.tvs).to_numpy()
    q = q[five].reset_index(drop=True)
    new = np.r_[True, (q.radar[1:].to_numpy() != q.radar[:-1].to_numpy()) | (q.sid[1:].to_numpy() != q.sid[:-1].to_numpy()) | (np.diff(q.t) > 720)] if len(q) else np.zeros(0, bool)
    group = np.cumsum(new)
    q["scans"] = pd.Series(group).groupby(group).cumcount().to_numpy() + 1 if len(q) else []
    q["was_tvs"] = q.tvs.groupby(group).cummax().to_numpy() if len(q) else []
    q["warned_storm"], q["warned_storm_to"] = (warned(war, q.t.to_numpy(float) + LIST_S, *moved(q.lat.to_numpy(), q.lon.to_numpy(), (q.east * LIST_S).to_numpy(), (q.north * LIST_S).to_numpy()), w) for w in (("TO", "SV"), ("TO",)))
    # The place in the corridor is drawn once for each cell and scan, so rules that keep the same one see the same place.
    r = np.random.default_rng(dt.date.fromisoformat(day).toordinal())
    q["eta"], q["side"] = r.random(len(q)) * HORIZON, (2 * r.random(len(q)) - 1) * CORRIDOR
    near = trop[(trop[:, 0] >= b - 43200) & (trop[:, 0] < b + 86400 + 43200)]
    trops = lambda t, la, lo: np.array([bool(len(near)) and (km(near[:, 1], near[:, 2], y, x)[abs(near[:, 0] - z) <= 4 * 3600] <= 500).any() for z, y, x in zip(t, la, lo)], bool)
    n = {}
    for k in rules:
        h = headlines(q[(q.kt >= 1) & RULES[k](q)], b, war, rep, tor, trops)
        h.to_parquet(f"{out}/headlines-{list(RULES).index(k)}-{day}.parquet")
        n[k] = len(h)
    # The other way round: every tornado, and every scan by which the app would have told this spot of a rotation before.
    rows = []
    for x in tor:
        if x["day"] != day:
            continue
        c = q[(q.t + LIST_S <= x["t0"]) & (q.t + LIST_S >= x["t0"] - HORIZON) & (abs(q.lat - x["lat"]) < 2.5) & (abs(q.lon - x["lon"]) < 3.5)]
        c = c[c.kt >= 1]
        base = {"id": x["id"], "day": day, "t0": x["t0"], "lat": x["lat"], "lon": x["lon"], "ef": x["ef"], "tropical": bool(trops([x["t0"]], [x["lat"]], [x["lon"]])[0])}
        on = [w for w in war if w[0] <= x["t0"] < w[1]]
        import shapely

        first = [w[0] for w in on if w[2] == "TO" and shapely.contains_xy(w[3], x["lon"], x["lat"])]
        base["to_min"] = (x["t0"] - min(first)) / 60 if first else np.nan
        first = [w[0] for w in on if shapely.contains_xy(w[3], x["lon"], x["lat"])]
        base["any_min"] = (x["t0"] - min(first)) / 60 if first else np.nan
        told = []
        for g in c.itertuples():
            s = g.t + LIST_S
            m1 = c.loc[[g.Index]]
            eta1, side1 = along(m1, s, x["lat"], x["lon"])
            if 0 <= eta1[0] <= HORIZON and side1[0] <= PASS:
                cov = warned(war, np.array([s]), np.array([x["lat"]]), np.array([x["lon"]]))[0]
                own = {"warned_storm": g.warned_storm, "warned_storm_to": g.warned_storm_to}
                told.append({**base, **own, "t": g.t, "min": (x["t0"] - s) / 60, "eta": eta1[0] / 60, "side": side1[0], "covered": cov, "scans": g.scans, "was_tvs": g.was_tvs, **{k: getattr(g, k) for k in SEEN}})
        rows += told or [{**base, "min": np.nan}]
    pd.DataFrame(rows).to_parquet(f"{out}/tornadoes-{day}.parquet")
    return day, n, len({x["id"] for x in rows}) if rows else 0


def main(work, days, out, rules):
    os.makedirs(out, exist_ok=True)
    days = D.allowed(days)
    war, trop = warnings(work), tropical(work)
    years = sorted({int(d[:4]) for d in days} | {int(d[:4]) + (d[5:] == "12-31") for d in days} - {2026})
    rep, tor = reports(work, years), truth.tornadoes([f"{work}/events/{y}.csv.gz" for y in range(2020, 2026)])
    for x in tor:
        x["day"] = str(dt.datetime.fromtimestamp(x["t0"] - 43200, dt.timezone.utc).date())
    jobs = []
    for d in days:
        b = begins(d)
        lo, hi = b - 7200, b + 86400 + 7200
        jobs.append((work, d, out, [w for w in war if w[1] > lo and w[0] < hi], rep[(rep.t > lo) & (rep.t < hi)], trop, [x for x in tor if lo < x["t0"] < hi], rules))
    with Pool(4) as p:
        for r in p.imap_unordered(one, jobs):
            print(*r, flush=True)


if __name__ == "__main__":
    main(sys.argv[2], open(sys.argv[3]).read().split(), sys.argv[4], sys.argv[5:] or list(RULES))
