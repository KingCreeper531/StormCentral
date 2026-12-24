"""
Step 1d. The pairs: one tornado storm, one storm of the same day without a tornado, as alike as possible at the moment.

  python pairs.py <first.parquet> <work> <list of days> <out.parquet>

Limits for both halves are in STRICT (difference allowed). A storm is used once. Which storms without a tornado count depends
on whether one would have been noticed: EYES gives three rules, "main" is the one the results rest on.
"""
import glob
import json
import os
import sys
import zipfile

import numpy as np
import pandas as pd
from scipy.optimize import linear_sum_assignment

import first_look as FL
from truth import _seconds, km, moved

# What must agree, and by how much. Beam height in km at the rotation itself; rotation in m/s and 1/s.
STRICT = dict(r_h=0.2, hours=1.5, ps_srh01=90, ps_ebshear=15, cape=12, ps_mlcin=75, ps_pwat=0.4, r_vrot=4, r_az=0.003, ps_p98ll=0.003, rank30=2)
SCALE = dict(r_h=0.12, hours=0.75, ps_srh01=45, ps_ebshear=7.5, cape=6, ps_mlcin=40, ps_pwat=0.2, r_vrot=2, r_az=0.0015, ps_p98ll=0.0015, rank30=1.5)
LOOSE = {k: v * 1.5 if k not in ("r_h",) else 0.3 for k, v in STRICT.items()}
APART_KM = 30


def sun(t, lat, lon):
    """Height of the sun in degrees (good to a few tenths)."""
    n = np.asarray(t, float) / 86400 + 2440587.5 - 2451545.0
    g, q = np.radians((357.529 + 0.98560028 * n) % 360), (280.459 + 0.98564736 * n) % 360
    lo = np.radians(q + 1.915 * np.sin(g) + 0.020 * np.sin(2 * g))
    e = np.radians(23.439 - 0.00000036 * n)
    ra, dec = np.arctan2(np.cos(e) * np.sin(lo), np.cos(lo)), np.arcsin(np.sin(e) * np.sin(lo))
    h = np.radians((18.697374558 + 24.06570982441908 * n) % 24 * 15 + lon) - ra
    a = np.radians(lat)
    return np.degrees(np.arcsin(np.sin(a) * np.sin(dec) + np.cos(a) * np.cos(dec) * np.cos(h)))


def surveys(work, days):
    """Reports on these days that came from a survey by the weather service: time and place."""
    out = []
    for f in sorted(glob.glob(f"{work}/events/*.csv.gz")):
        d = pd.read_csv(f, dtype=str, usecols=["SOURCE", "BEGIN_DATE_TIME", "CZ_TIMEZONE", "BEGIN_LAT", "BEGIN_LON"]).dropna()
        d = d[d.SOURCE == "NWS Storm Survey"]
        t = np.array([_seconds(a, z) for a, z in zip(d.BEGIN_DATE_TIME, d.CZ_TIMEZONE)], float)
        out.append(np.c_[t, d.BEGIN_LAT.astype(float), d.BEGIN_LON.astype(float)])
    a = np.concatenate(out)
    day = pd.to_datetime(a[:, 0] - 43200, unit="s").strftime("%Y-%m-%d")
    return a[np.isin(day, list(days))]


def warned(work, days):
    import shapefile
    from shapely.geometry import shape

    sec = lambda s: pd.Timestamp(f"{s[:4]}-{s[4:6]}-{s[6:8]}T{s[8:10]}:{s[10:12]}Z").timestamp()
    out = []
    for z in sorted(glob.glob(f"{work}/warn/*.zip")):
        o = f"{work}/warn/{os.path.basename(z)[:4]}"
        if not os.path.isdir(o):
            zipfile.ZipFile(z).extractall(o)
        r = shapefile.Reader(glob.glob(f"{o}/*.shp")[0])
        for i, rec in enumerate(r.iterRecords()):
            if rec["PHENOM"] != "TO" or rec["SIG"] != "W":
                continue
            t0 = sec(rec["ISSUED"])
            if pd.Timestamp(t0 - 43200, unit="s").strftime("%Y-%m-%d") not in days:
                continue
            out.append((t0, sec(rec["EXPIRED"]), shape(r.shape(i).__geo_interface__)))
    return out


def seen(m, work, days):
    """Would a tornado of this storm have been noticed in the hour after the moment?"""
    import shapely

    tr = np.genfromtxt(f"{work}/tract.txt", delimiter=",", skip_header=1, usecols=(3, 4, 5), encoding="utf-8-sig")
    sv, wa = surveys(work, days), warned(work, days)
    w0, w1 = np.array([w[0] for w in wa]), np.array([w[1] for w in wa])
    rows = []
    for r in m.itertuples():
        t = r.t + np.arange(0, 3601, 300)
        la, lo = moved(r.lat, r.lon, r.u / 1000 * (t - r.t), r.v / 1000 * (t - r.t))
        k = np.abs(tr[:, 1] - r.lat) < 2
        d = km(la[3:10, None], lo[3:10, None], tr[k, 1], tr[k, 2]) <= 10
        people = np.median(d @ tr[k, 0])
        light = np.mean(sun(t[3:10], la[3:10], lo[3:10]) > -3)
        n = (np.abs(sv[:, 0] - r.t - 1800) <= 5400) & (np.abs(sv[:, 1] - r.lat) < 2)
        survey = bool(n.any() and (km(la[:, None], lo[:, None], sv[n, 1], sv[n, 2]) <= 20).any())
        tw = False
        for i in np.flatnonzero((w0 <= t[-1]) & (w1 >= r.t - 900)):
            q = (t >= w0[i]) & (t <= w1[i])
            q[0] |= w0[i] <= r.t <= w1[i]
            if q.any() and shapely.contains_xy(wa[i][2], lo[q], la[q]).any():
                tw = True
                break
        # Under a warning now, before the hour begins.
        rows.append((people, light, survey, tw))
    x = pd.DataFrame(rows, columns=["people", "light", "survey", "warned"], index=m.index)
    return m.drop(columns=[c for c in x if c in m]).join(x)


EYES = {
    "all": lambda m: np.ones(len(m), bool),
    "main": lambda m: (((m.light > 0.5) & (m.people >= 1500)) | (m.people >= 8000)) & (~m.warned | m.survey),
    "hard": lambda m: (m.light > 0.5) & (m.people >= 5000) & ~m.warned,
}


def match(a, b, lim, apart_km=APART_KM, same=False):
    """The most pairs with the least total difference, day by day. Index pairs into a and b."""
    out = []
    f = lambda m: np.stack([m[c].to_numpy(float) for c in lim], 1)
    L, S = np.array(list(lim.values())), np.array([SCALE[c] for c in lim])
    for d, g in a.groupby("day"):
        n = b[b.day == d]
        if not len(n):
            continue
        D = f(g)[:, None] - f(n)
        ok = (np.abs(D) <= L).all(2) & (FL.apart(g, n) >= apart_km) & (g.ps_id.to_numpy()[:, None] != n.ps_id.to_numpy()) & (g.name.to_numpy()[:, None] != n.name.to_numpy())
        if "storm" in g:
            ok &= g.storm.to_numpy()[:, None] != n.storm.to_numpy()
        c = np.where(ok, np.sqrt(((D / S) ** 2).mean(2)), 1e3)
        i, j = linear_sum_assignment(c)
        used = set()
        for p, q in sorted(zip(i, j), key=lambda z: c[z]):
            s = n.storm.iloc[q]
            if c[p, q] < 1e3 and s not in used:
                used.add(s)
                out.append((g.index[p], n.index[q], float(c[p, q])))
    return out


def ready(first):
    m = pd.read_parquet(first)
    m = m[(m.why == "") & m.r_vrot.notna()].reset_index(drop=True)
    m["cape"] = np.sqrt(np.maximum(m.ps_mlcape, 0))
    m["ps_mlcin"] = np.maximum(m.ps_mlcin, -250)
    return m


BALANCE = ["r_vrot", "r_az", "r_h", "range", "rank30", "ps_srh01", "ps_ebshear", "ps_mlcape", "ps_mlcin", "ps_pwat", "hours", "ps_p98ll", "ps_p98ml", "ps_maxll", "r_wide", "seen30", "age", "ps_size", "ps_mesh"]


def balance(m, prs):
    t, n = m.loc[[p[0] for p in prs]], m.loc[[p[1] for p in prs]]
    a, b = m[m.tor], m[~m.tor]
    rows = []
    for c in BALANCE:
        s = np.sqrt((a[c].var() + b[c].var()) / 2)
        rows.append((c, a[c].mean(), b[c].mean(), (a[c].mean() - b[c].mean()) / s, t[c].mean(), n[c].mean(), (t[c].mean() - n[c].mean()) / s))
    return pd.DataFrame(rows, columns=["what", "tornado all", "none all", "diff before (sd)", "tornado pairs", "twin", "diff after (sd)"])


if __name__ == "__main__":
    first, work, listed, out = sys.argv[1:5]
    days = set(open(listed).read().split())
    m = ready(first)
    m = seen(m, work, days)
    m.to_parquet(out.replace(".parquet", "-pool.parquet"))
    print("storms with a tornado", int(m.tor.sum()), "on", m[m.tor].day.nunique(), "days; possible twins", int((~m.tor).sum()))
    res = {}
    for limits, lim in (("strict", STRICT), ("loose", LOOSE)):
        for eyes, f in EYES.items():
            n = m[~m.tor]
            p = match(m[m.tor], n[f(n)], lim)
            res[f"{limits}/{eyes}"] = [len(p), len({m.day[i] for i, _, _ in p})]
            if (limits, eyes) == ("strict", "main"):
                main = p
    print(json.dumps(res))
    pd.DataFrame([dict(pair=k, tor=m.name[i], twin=m.name[j], far=c, day=m.day[i]) for k, (i, j, c) in enumerate(main)]).to_parquet(out)
    print(balance(m, main).round(3).to_string())
