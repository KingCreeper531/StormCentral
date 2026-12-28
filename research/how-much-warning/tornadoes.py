"""
Tornadoes for "how much warning" (RULES.md). No warning is read here.
  python tornadoes.py <folder>   reads <folder>/se/<year>.csv.gz, ref/nexrad.json, ref/spc<year>.csv; writes tornadoes.pkl and points.pkl
"""
import json
import sys

import numpy as np
import pandas as pd

YEARS = range(2008, 2023)
END = pd.Timestamp("2023-01-01")
EPOCH = pd.Timestamp("1970-01-01")
KM = 111.195
COLS = ["BEGIN_YEARMONTH", "BEGIN_DAY", "BEGIN_TIME", "END_YEARMONTH", "END_DAY", "END_TIME", "EVENT_ID", "STATE", "STATE_FIPS", "CZ_TYPE", "CZ_FIPS", "EVENT_TYPE", "CZ_TIMEZONE", "TOR_F_SCALE",
        "TOR_LENGTH", "TOR_OTHER_CZ_STATE", "TOR_OTHER_CZ_FIPS", "BEGIN_LAT", "BEGIN_LON", "END_LAT", "END_LON"]
POSTAL = dict(AL=1, AZ=4, AR=5, CA=6, CO=8, CT=9, DE=10, DC=11, FL=12, GA=13, ID=16, IL=17, IN=18, IA=19, KS=20, KY=21, LA=22, ME=23, MD=24, MA=25, MI=26, MN=27, MS=28, MO=29, MT=30, NE=31, NV=32, NH=33, NJ=34,
              NM=35, NY=36, NC=37, ND=38, OH=39, OK=40, OR=41, PA=42, RI=44, SC=45, SD=46, TN=47, TX=48, UT=49, VT=50, VA=51, WA=53, WV=54, WI=55, WY=56)


def far(a, b, c, d):
    """km between two places, good for short ways"""
    return KM * np.hypot(np.subtract(a, c), np.subtract(b, d) * np.cos(np.radians(np.add(a, c) / 2)))


def clean(r, say=print):
    """Rows of the record -> pieces with minutes since 1970, UTC."""
    r = r[(r.EVENT_TYPE == "Tornado") & ~r.STATE_FIPS.isin([2, 15]) & (r.STATE_FIPS <= 56)].copy()
    say("time zones", r.CZ_TIMEZONE.value_counts().to_dict())
    z = pd.to_numeric(r.CZ_TIMEZONE.str.extract(r"(-?\d+)$")[0])
    drop = dict(zone_without_number=z.isna(), no_place=r[["BEGIN_LAT", "BEGIN_LON", "END_LAT", "END_LON"]].isna().any(axis=1))

    def minute(ym, d, t):
        return (pd.to_datetime((ym * 100 + d).astype(str), format="%Y%m%d") - EPOCH).dt.days * 1440 + t // 100 * 60 + t % 100 - z.fillna(0) * 60
    r["b"], r["e"] = minute(r.BEGIN_YEARMONTH, r.BEGIN_DAY, r.BEGIN_TIME), minute(r.END_YEARMONTH, r.END_DAY, r.END_TIME)
    drop["ends_before_begin"] = r.e < r.b
    drop["2023"] = r.b >= (END - EPOCH).days * 1440
    bad = np.zeros(len(r), bool)
    for k, v in drop.items():
        say("left out,", k, int((v & ~bad).sum()))
        bad |= v.to_numpy()
    r = r[~bad].reset_index(drop=True)
    r["ef"] = r.TOR_F_SCALE.str[-1].replace("U", "0").astype(int)
    r["km"] = far(r.BEGIN_LAT, r.BEGIN_LON, r.END_LAT, r.END_LON)
    d = r.e - r.b
    r["odd"] = ((d == 0) & (r.TOR_LENGTH > 2)) | ((d > 0) & (np.maximum(r.TOR_LENGTH, r.km / 1.609) / np.maximum(d, 1) * 60 > 100))
    say("only the start point used (odd speed)", int(r.odd.sum()))
    r["county"] = r.STATE_FIPS * 1000 + r.CZ_FIPS
    r["next_county"] = r.TOR_OTHER_CZ_STATE.map(POSTAL) * 1000 + r.TOR_OTHER_CZ_FIPS
    return r


def join(r):
    """The piece that follows each piece, or -1. The record's own next county first (10 km, 15 minutes), else 3 km and 3 minutes."""
    o = r.sort_values("b", kind="stable")
    b, idx = o.b.to_numpy(), o.index.to_numpy()
    la, lo, co = o.BEGIN_LAT.to_numpy(), o.BEGIN_LON.to_numpy(), o.county.to_numpy()
    pairs = []
    for i, (e, a, c, k, n, b0) in enumerate(zip(r.e, r.END_LAT, r.END_LON, r.county, r.next_county, r.b)):
        named = n == n
        s = slice(np.searchsorted(b, e - 15), np.searchsorted(b, e + 15, "right"))
        d, dt = far(la[s], lo[s], a, c), np.abs(b[s] - e)
        ok = (co[s] != k) & (idx[s] != i) & (b[s] >= b0)
        ok &= (co[s] == n) & (d <= 10) if named else (d <= 3) & (dt <= 3)
        pairs += [(not named, d[j] + dt[j], i, idx[s][j]) for j in np.flatnonzero(ok)]
    after, before = np.full(len(r), -1), np.full(len(r), -1)
    for _, _, i, j in sorted(pairs):
        if after[i] < 0 and before[j] < 0:
            k = j  # no rings
            while k >= 0 and k != i:
                k = after[k]
            if k < 0:
                after[i], before[j] = j, i
    return after, before


def sun(lat, lon, minute):
    """Height of the sun in degrees (the usual low-precision formula, good to about 0.01 degrees)."""
    n = np.asarray(minute) / 1440 + 2440587.5 - 2451545
    g = np.radians((357.528 + 0.9856003 * n) % 360)
    q = (280.460 + 0.9856474 * n) % 360
    l, e = np.radians(q + 1.915 * np.sin(g) + 0.020 * np.sin(2 * g)), np.radians(23.439 - 4e-7 * n)
    ra, de = np.arctan2(np.cos(e) * np.sin(l), np.cos(l)), np.arcsin(np.sin(e) * np.sin(l))
    h = np.radians((280.46062 + 360.98564737 * n + lon) % 360) - ra
    la = np.radians(lat)
    return np.degrees(np.arcsin(np.sin(la) * np.sin(de) + np.cos(la) * np.cos(de) * np.cos(h)))


def radars(path):
    f = json.load(open(path))["features"]
    x = pd.DataFrame([(q["id"], *q["geometry"]["coordinates"][:2]) for q in f if q["id"] != "HDC"], columns=["id", "lon", "lat"])
    x["since"] = np.where(x.id == "LGX", (pd.Timestamp("2011-10-01") - EPOCH).days * 1440, 0)
    return x


def build(r, rad):
    """Pieces -> tornadoes, and points at most 1 km apart along them."""
    after, before = join(r)
    P, T = [], []
    a = {c: r[c].to_numpy() for c in ("b", "e", "BEGIN_LAT", "BEGIN_LON", "END_LAT", "END_LON", "km", "odd", "ef", "county", "EVENT_ID")}
    for s in np.flatnonzero(before < 0):
        k, chain = s, []
        while k >= 0:
            chain.append(k)
            k = after[k]
        t = len(T)
        for i in chain:
            n = 1 if a["odd"][i] else int(np.ceil(a["km"][i])) + 1
            f = np.linspace(0, 1, n) if n > 1 else np.zeros(1)
            P.append(np.column_stack([np.full(n, t), a["BEGIN_LAT"][i] + f * (a["END_LAT"][i] - a["BEGIN_LAT"][i]), a["BEGIN_LON"][i] + f * (a["END_LON"][i] - a["BEGIN_LON"][i]),
                                      np.floor(a["b"][i] + f * (a["e"][i] - a["b"][i]) + 1e-6), np.full(n, a["county"][i])]))
        T.append((a["EVENT_ID"][s], a["b"][s], max(a["e"][i] for i in chain), a["BEGIN_LAT"][s], a["BEGIN_LON"][s], max(a["ef"][i] for i in chain), sum(a["km"][i] for i in chain), len(chain)))
    p = pd.DataFrame(np.vstack(P), columns=["tor", "lat", "lon", "t", "county"]).astype(dict(tor=int, t=int, county=int))
    t = pd.DataFrame(T, columns=["id", "b", "e", "lat", "lon", "ef", "km", "pieces"])
    d = np.where(rad.since.to_numpy() <= p.t.to_numpy()[:, None], far(p.lat.to_numpy()[:, None], p.lon.to_numpy()[:, None], rad.lat.to_numpy(), rad.lon.to_numpy()), np.inf)
    p["radar"] = d.min(axis=1)
    t["radar"] = p.groupby("tor").radar.mean()
    t["start"] = p.groupby("tor").head(1).index.to_numpy()  # row of the first point
    return groups(t), p


def groups(t):
    t["strength"] = t.ef.clip(0, 3)
    day = (t.b - 720) // 1440  # from 12 to 12 UTC
    t["day"] = day.astype(int)
    when = EPOCH + pd.to_timedelta(t.day, unit="D")
    t["year"], t["season"] = (EPOCH + pd.to_timedelta(t.b, unit="min")).dt.year, (when.dt.month % 12) // 3
    t["block"] = t.year * 1000 + (t.day - (pd.to_datetime(t.year.astype(str) + "-01-01") - EPOCH).dt.days + 1) // 5  # five days, never across a year
    t["region"] = np.searchsorted([-100, -92, -85], t.lon)
    t["sun"] = sun(t.lat, t.lon, t.b)
    t["light"] = np.select([t.sun > -0.833, t.sun < -6], ["day", "night"], "twilight")
    t["ring"] = np.searchsorted([30, 60, 90], t.radar / 1.609344)
    t["minutes_long"] = t.e - t.b
    first = np.ones(len(t), bool)
    for _, g in t.sort_values("b", kind="stable").groupby("day"):
        la, lo, ix = g.lat.to_numpy(), g.lon.to_numpy(), g.index.to_numpy()
        for k in range(1, len(g)):
            first[ix[k]] = not (far(la[:k], lo[:k], la[k], lo[k]) <= 300).any()
    t["first"] = first
    return t


if __name__ == "__main__":
    F = sys.argv[1]
    raw = pd.concat([pd.read_csv(f"{F}/se/{y}.csv.gz", usecols=COLS, low_memory=False).query("EVENT_TYPE == 'Tornado'") for y in YEARS], ignore_index=True)
    r = clean(raw)
    t, p = build(r, radars(f"{F}/ref/nexrad.json"))
    t.to_pickle(f"{F}/tornadoes.pkl")
    p.to_pickle(f"{F}/points.pkl")
    print(f"{len(r):,} pieces -> {len(t):,} tornadoes on {t.day.nunique():,} days, {len(p):,} points")
    s = pd.concat([pd.read_csv(f"{F}/ref/spc{y}.csv", dtype=dict(om=str)).assign(y=y) for y in YEARS])
    s = s[~s.st.isin(["AK", "HI", "PR", "VI", "GU"])]
    s = s[(s.ns == 1) | (s.sn == 0)]  # one row for each whole tornado, not its states' pieces
    c = pd.DataFrame(dict(ours=t.groupby("year").size(), spc=s.groupby("y").size()))
    c["percent"] = (100 * (c.ours / c.spc - 1)).round(1)
    print(c.T.to_string())
