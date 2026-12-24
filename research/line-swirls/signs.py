"""
The four signs of PLAN.md for every swirl of every set, as a table.

  python signs.py wind <out folder of sets.py> <wind.json> [eye.csv]      the model's wind ahead of the line, from Amazon's HRRR archive
  python signs.py table <out folder of sets.py> <wind.json> <spells.txt> <out.parquet> [eye.csv]
"""
import datetime as dt
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd

import lines as N
import radar
from sets import sets

HRRR = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com"
WANT = [("UGRD", "700 mb"), ("VGRD", "700 mb"), ("UGRD", "10 m above ground"), ("VGRD", "10 m above ground")]


def hour(t):
    return int(t // 3600 * 3600)


def fields(h):
    """The four wind fields of one hour's analysis, with the grid's places. Grid-relative winds are turned to true east and north."""
    import eccodes as ec

    d = dt.datetime.fromtimestamp(h, dt.timezone.utc)
    url = f"{HRRR}/hrrr.{d:%Y%m%d}/conus/hrrr.t{d:%H}z.wrfprsf00.grib2"
    r = radar.get(url + ".idx")
    if r is None:
        return None
    rows = [l.split(":") for l in r.text.strip().split("\n")]
    out = []
    for name, level in WANT:
        i = next((i for i, q in enumerate(rows) if q[3] == name and q[4] == level), None)
        if i is None:
            return None
        end = int(rows[i + 1][1]) - 1 if i + 1 < len(rows) else ""
        b = radar.get(url, {"Range": f"bytes={rows[i][1]}-{end}"}).content
        g = ec.codes_new_from_message(b)
        ny, nx = ec.codes_get(g, "Ny"), ec.codes_get(g, "Nx")
        out.append(ec.codes_get_values(g).reshape(ny, nx).astype(np.float32))
        ec.codes_release(g)
    return out


class Lambert:
    """HRRR's grid: Lambert conformal, 3 km, tangent at 38.5 N, 97.5 W."""

    R, P, O = 6371.229, np.radians(38.5), -97.5

    def __init__(self):
        self.n = np.sin(self.P)
        self.F = np.cos(self.P) * np.tan(np.pi / 4 + self.P / 2) ** self.n / self.n
        self.rho0 = self.R * self.F / np.tan(np.pi / 4 + self.P / 2) ** self.n
        self.x0, self.y0 = self._xy(21.138123, -122.719528)

    def _xy(self, lat, lon):
        r = self.R * self.F / np.tan(np.pi / 4 + np.radians(lat) / 2) ** self.n
        a = self.n * np.radians(np.asarray(lon) - self.O)
        return r * np.sin(a), self.rho0 - r * np.cos(a)

    def at(self, lat, lon):
        x, y = self._xy(lat, lon)
        return np.rint((x - self.x0) / 3).astype(int), np.rint((y - self.y0) / 3).astype(int)

    def turn(self, u, v, lon):
        a = self.n * np.radians(lon - self.O)
        return u * np.cos(a) + v * np.sin(a), -u * np.sin(a) + v * np.cos(a)


def back(site, x, y):
    """km east and north of a radar → latitude, longitude."""
    la, lo = N.RADARS[site]
    c, a, p = np.hypot(x, y) / 6371.0, np.arctan2(x, y), np.radians(la)
    q = np.arcsin(np.sin(p) * np.cos(c) + np.cos(p) * np.sin(c) * np.cos(a))
    return np.degrees(q), lo + np.degrees(np.arctan2(np.sin(a) * np.sin(c) * np.cos(p), np.cos(c) - np.sin(p) * np.sin(q)))


def wind(Q, out):
    """Shear from 10 m to 700 hPa, middle value 20 to 60 km ahead (45 degrees to both sides), for every swirl of the sets."""
    have = json.load(open(out)) if os.path.exists(out) else {}
    by, lam = {}, Lambert()
    for r, own, ot in Q:
        for s in [own, *ot]:
            k = f"{r['n']}:{s['x']}:{s['y']}"
            if k not in have:
                by.setdefault(hour(r["zero"]), []).append((k, r, s))
    s = np.arange(-60, 61, 6.0)
    DX, DY = np.meshgrid(s, s)

    def work(h):
        f = fields(h)
        got = {}
        for k, r, w in by[h]:
            if f is None:
                got[k] = None
                continue
            d, along = np.hypot(DX, DY), DX * r["u"] + DY * r["v"]
            m = (d >= 20) & (d <= 60) & (along >= 0.7 * d * np.hypot(r["u"], r["v"]))
            la, lo = back(r["site"], w["x"] + DX[m], w["y"] + DY[m])
            i, j = lam.at(la, lo)
            ok = (i >= 0) & (j >= 0) & (i < f[0].shape[1]) & (j < f[0].shape[0])
            q = [np.median(g[j[ok], i[ok]]) for g in f] if ok.sum() >= 5 else None
            got[k] = None if q is None else [round(float(z), 2) for z in lam.turn(q[0] - q[2], q[1] - q[3], np.median(lo))]
        return got

    with ThreadPoolExecutor(4) as ex:
        for n, g in enumerate(ex.map(work, sorted(by))):
            have |= g
            if n % 20 == 19:
                json.dump(have, open(out, "w"))
    json.dump(have, open(out, "w"))
    print(len(have), "swirls,", sum(v is None for v in have.values()), "without wind")


def deep(s):
    """Height of the highest tilt that still shows it (8 m/s or more), with at most one gap in a row on the way up."""
    top, miss = None, 0
    for c in sorted(s["tilts"], key=lambda c: c["el"]):
        if (c["vrot"] or 0) >= 8:
            top, miss = c["h"], 0
        else:
            miss += 1
            if miss > 1:
                break
    return top


def signs(r, s, w):
    three = [c for c in s["scans"][-3:] if c["vrot"] is not None]
    o = dict(vrot=np.mean([c["vrot"] for c in three]), shear=np.mean([c["shear"] for c in three]), wide=np.median([c["wide"] for c in three]), deep=deep(s) if s["tilts"] else np.nan, kdp=(s["rain"] or {}).get("kdp95", np.nan), far=s["far"], have=s["scans"][-1]["have"], h=s["scans"][-1]["h"], ref=(s["rain"] or {}).get("ref95", np.nan))
    if w and "front" in s:
        e, n, bent = s["front"]
        # At right angles to the front, on the side the line moves to.
        a = np.array([n, -e]) * (1 if n * r["u"] - e * r["v"] >= 0 else -1)
        o |= dict(cross=float(w[0] * a[0] + w[1] * a[1]), bulk=float(np.hypot(*w)), bent=bent, ahead=s["ahead"])
    q = [c for c in s["scans"] if c["vrot"] is not None and c["t"] >= r["zero"] - 720]
    if len(q) >= 4:
        o["narrowing"] = float(np.polyfit([(c["t"] - r["zero"]) / 600 for c in q], [c["wide"] for c in q], 1)[0])
    return o


def table(Q, wnd, spells):
    sp = {d: i for i, l in enumerate(open(spells)) for d in l.split()}
    rows = []
    for r, own, ot in Q:
        for i, s in enumerate([own, *ot]):
            rows.append(dict(set=r["n"], day=r["day"], spell=sp[r["day"]], name=f"{r['site']}-{int(r['zero'])}-{s['x']:.0f}-{s['y']:.0f}", tor=i == 0, ef=r["ef"], site=r["site"], zero=r["zero"]) | signs(r, s, wnd.get(f"{r['n']}:{s['x']}:{s['y']}")))
    return pd.DataFrame(rows)


if __name__ == "__main__":
    what, folder, w = sys.argv[1:4]
    f = sys.argv[4 if what == "wind" else 6 : ]
    eye = dict(zip(*pd.read_csv(f[0])[["n", "eye"]].values.T)) if f else None
    Q, _ = sets(folder, eye)
    if what == "wind":
        wind(Q, w)
    else:
        d = table(Q, json.load(open(w)), sys.argv[4])
        d.to_parquet(sys.argv[5])
        print(len(d), "swirls in", d.set.nunique(), "sets")
