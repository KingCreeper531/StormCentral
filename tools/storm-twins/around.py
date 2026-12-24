"""
What surrounded each storm, apart from the radar: the wind close to the ground and the cloud base (HRRR), lightning (GLM),
other cells and tornadoes near. Only from before the moment.

  python around.py hrrr|glm|near <storms.parquet> <out.parquet> [work folder] [tornadoes.pkl]
  storms: name, day, t, lat, lon, u, v, radar
"""
import datetime as dt
import io
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

import radar
from truth import km, moved, places

UTC = dt.timezone.utc
HRRR = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com"
LEVELS = (1000, 975, 950, 925, 900, 875, 850, 825, 800, 775, 750, 700)
AHEAD_KM, DISC_KM = 35, 25  # the air it takes in: a disc ahead and 45 degrees to the right of its motion


def _grid():
    import pyproj

    p = pyproj.Proj(proj="lcc", lat_1=38.5, lat_2=38.5, lat_0=38.5, lon_0=-97.5, R=6371229)
    x0, y0 = p(-122.719528, 21.138123)
    return p, x0, y0


def fields(day, hour, want):
    """want: {(name, level text)} → 2D arrays of one analysis."""
    import eccodes as E

    key = f"{HRRR}/hrrr.{day:%Y%m%d}/conus/hrrr.t{hour:02d}z.wrfprsf00.grib2"
    idx = radar.get(key + ".idx")
    if idx is None:
        return None
    lines = [l.split(":") for l in idx.text.strip().split("\n")]
    at = [int(l[1]) for l in lines] + [None]
    hits = [(at[i], at[i + 1], (l[3], l[4])) for i, l in enumerate(lines) if (l[3], l[4]) in want]
    # Neighbours in the file come in one request.
    runs = []
    for a, b, k in hits:
        if runs and runs[-1][1] == a:
            runs[-1][1] = b
            runs[-1][2].append(k)
        else:
            runs.append([a, b, [k]])

    def one(r):
        got = radar.get(key, {"Range": f"bytes={r[0]}-{'' if r[1] is None else r[1] - 1}"})
        out, f = {}, io.BytesIO(got.content)
        pos, raw = 0, got.content
        for k in r[2]:
            n = int.from_bytes(raw[pos + 8 : pos + 16], "big")
            h = E.codes_new_from_message(raw[pos : pos + n])
            v = E.codes_get_values(h).astype(np.float32)
            out[k] = v.reshape(E.codes_get(h, "Ny"), E.codes_get(h, "Nx"))
            E.codes_release(h)
            pos += n
        return out

    res = {}
    with ThreadPoolExecutor(6) as ex:
        for o in ex.map(one, runs):
            res |= o
    return res


def srh(z, u, v, cx, cy, top):
    h = np.unique(np.r_[z[0], z[(z > z[0]) & (z < top)], top])
    a, b = np.interp(h, z, u) - cx, np.interp(h, z, v) - cy
    return float(np.sum(a[1:] * b[:-1] - a[:-1] * b[1:]))


def hour(a):
    when, g = a
    want = {(n, f"{l} mb") for n in ("UGRD", "VGRD", "HGT") for l in LEVELS} | {("HGT", "surface"), ("HGT", "level of adiabatic condensation from sfc"), ("TMP", "2 m above ground"), ("DPT", "2 m above ground"), ("UGRD", "10 m above ground"), ("VGRD", "10 m above ground"), ("USTM", "0-6000 m above ground"), ("VSTM", "0-6000 m above ground"), ("VUCSH", "0-6000 m above ground"), ("VVCSH", "0-6000 m above ground"), ("HLCY", "1000-0 m above ground"), ("HLCY", "3000-0 m above ground"), ("CAPE", "0-3000 m above ground"), ("CIN", "90-0 mb above ground")}
    w = dt.datetime.fromtimestamp(when, UTC)
    try:
        f = fields(w, w.hour, want)
    except Exception as e:
        return [dict(name=r.name_, h_why=str(e)[:80]) for r in g.itertuples()]
    if f is None or ("USTM", "0-6000 m above ground") not in f:
        return [dict(name=r.name_, h_why="no file") for r in g.itertuples()]
    p, x0, y0 = _grid()
    out = []
    S = lambda n, l: f[(n, l)]
    for r in g.itertuples():
        head = np.arctan2(r.u, r.v) + np.pi / 4
        # The storm's place at the analysis, then ahead to the right.
        d = when - r.t
        la, lo = moved(r.lat, r.lon, r.u / 1000 * d + AHEAD_KM * np.sin(head), r.v / 1000 * d + AHEAD_KM * np.cos(head))
        x, y = p(lo, la)
        i, j = (x - x0) / 3000, (y - y0) / 3000
        n = int(DISC_KM / 3) + 1
        i0, j0 = int(round(i)), int(round(j))
        if not (n < i0 < 1799 - n and n < j0 < 1059 - n):
            out.append(dict(name=r.name_, h_why="outside"))
            continue
        sl = (slice(j0 - n, j0 + n + 1), slice(i0 - n, i0 + n + 1))
        J, I = np.mgrid[sl]
        disc = np.hypot(J - j, I - i) * 3 <= DISC_KM
        q = lambda n_, l: S(n_, l)[sl][disc].astype(float)
        zs = q("HGT", "surface")
        turn = np.sin(np.radians(38.5)) * np.radians(lo + 97.5)  # grid to earth
        ro = lambda a, b: (a * np.cos(turn) + b * np.sin(turn), b * np.cos(turn) - a * np.sin(turn))
        Z, U, V = [np.full(disc.sum(), 10.0)], [q("UGRD", "10 m above ground")], [q("VGRD", "10 m above ground")]
        for l in LEVELS:
            if ("HGT", f"{l} mb") in f:
                z = q("HGT", f"{l} mb") - zs
                Z.append(z), U.append(q("UGRD", f"{l} mb")), V.append(q("VGRD", f"{l} mb"))
        Z, U, V = np.array(Z), np.array(U), np.array(V)
        cx, cy = q("USTM", "0-6000 m above ground"), q("VSTM", "0-6000 m above ground")
        s500, s1000, s250 = [], [], []
        for k in range(disc.sum()):
            ok = np.r_[True, Z[1:, k] > 40]
            z, u, v = Z[ok, k], U[ok, k], V[ok, k]
            s500.append(srh(z, u, v, cx[k], cy[k], 500)), s1000.append(srh(z, u, v, cx[k], cy[k], 1000)), s250.append(srh(z, u, v, cx[k], cy[k], 250))
        su, sv = q("VUCSH", "0-6000 m above ground"), q("VVCSH", "0-6000 m above ground")
        m = lambda a: float(np.median(a))
        bu, bv = ro(m(cx), m(cy))
        shu, shv = ro(m(su), m(sv))
        sp = max(np.hypot(shu, shv), 1e-3)
        t2, d2 = q("TMP", "2 m above ground"), q("DPT", "2 m above ground")
        out.append(dict(name=r.name_, h_why="", h_srh500=m(s500), h_srh250=m(s250), h_srh1=m(s1000), h_hl1=m(q("HLCY", "1000-0 m above ground")), h_hl3=m(q("HLCY", "3000-0 m above ground")), h_lcl=float(np.median(125 * (t2 - d2))), h_t2=m(t2), h_d2=m(d2), h_cape3=m(q("CAPE", "0-3000 m above ground")), h_cin=m(q("CIN", "90-0 mb above ground")), h_bu=bu, h_bv=bv, h_shu=shu, h_shv=shv, h_mu=bu - 7.5 * shv / sp, h_mv=bv + 7.5 * shu / sp, h_wind10=m(np.hypot(U[0], V[0]))))
    return out


def hrrr(s):
    s = s.rename(columns={"name": "name_"})
    s["when"] = s.t // 3600 * 3600
    with Pool(4) as p:
        r = [x for q in p.imap_unordered(hour, list(s.groupby("when"))) for x in q]
    return pd.DataFrame(r)


def flashes(key):
    import h5py

    b, k = key
    for _ in range(2):
        try:
            with h5py.File(io.BytesIO(radar.get(f"https://{b}.s3.amazonaws.com/{k}").content)) as f:
                def v(n):
                    d = f[n]
                    a = d[:].astype(float) if d.dtype.kind == "f" else d[:].astype("u2").astype(float)
                    return a * float(d.attrs.get("scale_factor", [1])[0]) + float(d.attrs.get("add_offset", [0])[0]) if "scale_factor" in d.attrs else a
                return v("flash_lat"), v("flash_lon")
        except Exception:
            pass
    return None


def glm_hour(a):
    """Flashes within 15 km of each storm per minute of one clock hour."""
    h, g = a
    w = dt.datetime.fromtimestamp(h, UTC)
    b = "noaa-goes16" if h < 1744000000 else "noaa-goes19"  # GOES-19 took over on 2025-04-07
    ks = []
    for k, _, _ in radar.listing(f"https://{b}.s3.amazonaws.com", f"GLM-L2-LCFA/{w:%Y/%j/%H}/"):
        m = re.search(r"_s(\d{4})(\d{3})(\d\d)(\d\d)(\d\d)", k)
        t = dt.datetime(int(m[1]), 1, 1, int(m[3]), int(m[4]), int(m[5]), tzinfo=UTC).timestamp() + (int(m[2]) - 1) * 86400
        if ((g.t - 3600 <= t) & (t < g.t - 19)).any():
            ks.append((t, k))
    out = {}
    with ThreadPoolExecutor(8) as ex:
        for (t, _), f in zip(ks, ex.map(flashes, [(b, k) for _, k in ks])):
            if f is None:
                continue
            for r in g.itertuples():
                if r.t - 3600 <= t < r.t - 19:
                    la, lo = moved(r.lat, r.lon, r.u / 1000 * (t + 10 - r.t), r.v / 1000 * (t + 10 - r.t))
                    n = int((km(la, lo, f[0], f[1]) <= 15).sum()) if len(f[0]) else 0
                    out.setdefault(r.name_, []).append((t - r.t, n))
    return out


def glm(s):
    s = s.rename(columns={"name": "name_"})
    a = pd.concat([s.assign(h=s.t // 3600 * 3600), s.assign(h=(s.t - 3600) // 3600 * 3600)])
    all_ = {}
    with Pool(4) as p:
        for o in p.imap_unordered(glm_hour, list(a.groupby("h"))):
            for k, v in o.items():
                all_.setdefault(k, []).extend(v)
    rows = []
    for n, v in all_.items():
        v = np.array(v, float)
        rate = lambda lo, hi: (lambda q: q[:, 1].sum() / (len(q) / 3) if len(q) >= (hi - lo) * 3 * 0.7 else np.nan)(v[(v[:, 0] >= lo * 60) & (v[:, 0] < hi * 60)])
        rows.append(dict(name=n, g_n=len(v)) | {f"g_{-lo}": rate(lo, lo + 10) for lo in range(-60, 0, 10)})
    return pd.DataFrame(rows)


def near(s, work, tors):
    """Other cells of the same radar's list that joined the storm, and tornadoes of other storms before."""
    import pickle

    tor = pickle.load(open(tors, "rb"))
    out = []
    for d, g in s.groupby("day"):
        c = pd.read_parquet(f"{work}/lists/{d}.parquet")
        c = c[(c.MAX_DBZ >= 45) & (c.VIL >= 5)]
        tt = [q for q in tor if abs(q["t0"] - g.t.median()) < 86400]
        for r in g.itertuples():
            q = c[(c.NEXRAD == r.radar) & (c.t <= r.t + 60) & (c.t >= r.t - 2700)]
            pos = lambda t: moved(r.lat, r.lon, r.u / 1000 * (t - r.t), r.v / 1000 * (t - r.t))
            la, lo = pos(q.t.to_numpy(float))
            dist = np.atleast_1d(km(la, lo, q.LAT.to_numpy(float), q.LON.to_numpy(float)))
            age = (r.t - q.t.to_numpy()) / 60
            ts = np.unique(age)
            # Cells per list between 5 and 20 km of the storm, early and late; a merger leaves fewer cells and one nearer.
            ring = lambda a, b, lo_, hi_: np.mean([((age == x) & (dist > lo_) & (dist <= hi_)).sum() for x in ts if a <= x <= b] or [np.nan])
            old = [x for x in ts if 15 <= x <= 40]
            joined = 0
            for x in old:
                k = (age == x) & (dist > 6) & (dist <= 25)
                for i in np.flatnonzero(k):
                    e = q.iloc[i]
                    if not e.SKNT > 0:
                        continue
                    sp = e.SKNT * 0.000514444
                    cu, cv = -sp * np.sin(np.radians(e.DRCT)), -sp * np.cos(np.radians(e.DRCT))
                    ela, elo = moved(e.LAT, e.LON, cu * (r.t - e.t), cv * (r.t - e.t))
                    if float(km(ela, elo, r.lat, r.lon)) <= 5:
                        joined = 1
            other = [z for z in tt if r.t - 10800 <= z["t0"] < r.t - 300 and float(km(z["lat"], z["lon"], r.lat, r.lon)) <= 150]
            out.append(dict(name=r.name, n_joined=joined, n_early=ring(20, 45, 5, 20), n_late=ring(-1, 15, 5, 20), n_tor=len(other)))
    return pd.DataFrame(out)


if __name__ == "__main__":
    what, src, out, *a = sys.argv[1:]
    s = pd.read_parquet(src)
    r = {"hrrr": hrrr, "glm": glm, "near": near}[what](s, *a)
    r.to_parquet(out)
    print(what, len(r), r.notna().mean().round(2).to_dict())
