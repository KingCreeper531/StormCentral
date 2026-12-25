"""Which points had a severe report within 25 miles from 12 to 12 UTC, 2000 to 2025: truth.npz (any, sig: day x point; lat, lon of the points).
Needs in r/: SPC's three files (spc.noaa.gov/wcm) and an outline of the states as GeoJSON (states.json)."""
import csv, datetime as dt, io, json, zipfile
import numpy as np
from scipy.spatial import cKDTree
from shapely import contains_xy
from shapely.geometry import shape
from shapely.ops import unary_union

KM = 40.234
D0 = dt.date(2000, 1, 1)
DAYS = (dt.date(2025, 12, 31) - D0).days
LAT, LON = np.arange(50, 23.9, -0.5), np.arange(-125, -66.4, 0.5)
xyz = lambda la, lo: 6371 * np.c_[np.cos(np.radians(la)) * np.cos(np.radians(lo)), np.cos(np.radians(la)) * np.sin(np.radians(lo)), np.sin(np.radians(la))]


def points():
    land = unary_union([shape(f["geometry"]) for f in json.load(open("r/states.json"))["features"] if f["properties"]["name"] not in ("Alaska", "Hawaii", "Puerto Rico")])
    lo, la = np.meshgrid(LON, LAT)
    on = contains_xy(land, lo.ravel(), la.ravel())
    return on, la.ravel()[on], lo.ravel()[on]


def rows(name):
    if name.endswith("zip"):
        z = zipfile.ZipFile(name)
        f = io.TextIOWrapper(z.open([n for n in z.namelist() if n.endswith(".csv")][0]), errors="replace")
    else: f = open(name, errors="replace")
    yield from csv.DictReader(f)


def reports():
    """(day index, lat, lon, significant), a tornado's path as points about 5 km apart"""
    for kind, name in (("t", "r/1950-2025_actual_tornadoes.csv"), ("h", "r/1955-2025_hail.csv.zip"), ("w", "r/1955-2025_wind.csv.zip")):
        n = bad = 0
        for r in rows(name):
            if int(r["yr"]) < 2000: continue
            try:
                t = dt.datetime.fromisoformat(r["date"] + " " + r["time"]) + dt.timedelta(hours=0 if r["tz"] == "9" else 6)
                la, lo, m = float(r["slat"]), float(r["slon"]), float(r["mag"] or 0)
            except ValueError:
                bad += 1
                continue
            if not (20 < la < 52 and -130 < lo < -60) or (kind == "h" and m < 1): continue
            day = ((t - dt.timedelta(hours=12)).date() - D0).days
            if not 0 <= day < DAYS: continue
            sig = m >= {"t": 2, "h": 2, "w": 65}[kind]
            n += 1
            la2, lo2 = float(r["elat"] or 0), float(r["elon"] or 0)
            steps = 1
            if kind == "t" and la2 > 20 and lo2 < -60 and abs(la2 - la) < 4 and abs(lo2 - lo) < 5: steps = 1 + int(np.hypot(la2 - la, lo2 - lo) * 111 / 5)
            else: la2, lo2 = la, lo
            for k in range(steps + 1 if steps > 1 else 1): yield day, la + (la2 - la) * k / steps, lo + (lo2 - lo) * k / steps, sig
        print(kind, n, "reports", bad, "unreadable")


if __name__ == "__main__":
    on, la, lo = points()
    tree = cKDTree(xyz(la, lo))
    q = np.array(list(reports()))
    near = tree.query_ball_point(xyz(q[:, 1], q[:, 2]), KM)
    any_, sig = np.zeros((DAYS, len(la)), bool), np.zeros((DAYS, len(la)), bool)
    for d, s, n in zip(q[:, 0].astype(int), q[:, 3], near):
        any_[d, n] = True
        if s: sig[d, n] = True
    np.savez_compressed("truth.npz", any=any_, sig=sig, lat=la, lon=lo, on=on)
    print(len(la), "points; share of point-days with a report by year", [round(100 * float(any_[(dt.date(y, 1, 1) - D0).days:(dt.date(y + 1, 1, 1) - D0).days].mean()), 2) for y in range(2000, 2025)], "%")
    d = (dt.date(2011, 4, 27) - D0).days
    print("April 27, 2011:", any_[d].sum(), "points,", sig[d].sum(), "significant;", "Tuscaloosa", any_[d][np.argmin(np.hypot(la - 33.2, lo + 87.5))])
