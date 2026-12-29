"""TODAY.md, truth: NOAA's Storm Events on the points, 12 to 12 UTC, as truth.py does it with SPC's file. truth-today.npz (any, sig: day from January 1, 2021, x point) for 2021 to 2025, checked against SPC's.
Needs in se/: d2021_c20261119.gz and so on (ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles). usage, in the data folder: truth_today.py
truth_today.py 2026 makes truth-2026.npz, for the closed part only."""
import csv, datetime as dt, gzip, hashlib, io, os, subprocess, sys
import numpy as np
from scipy.spatial import cKDTree
from truth import D0 as OLD, KM, xyz

KINDS = {"Tornado": "t", "Hail": "h", "Thunderstorm Wind": "w"}
SUMS = {2021: "152e89ea4fae", 2022: "9dc456141499", 2023: "731b7c9e7390", 2024: "c8cd847ae2e0", 2025: "dfa462740144", 2026: "dc9f5ada3c40"}


def reports(year, d0, days):
    f = f"se/d{year}_c20261119.gz"
    assert hashlib.sha256(open(f, "rb").read()).hexdigest().startswith(SUMS[year]), f
    for r in csv.DictReader(io.TextIOWrapper(gzip.open(f), errors="replace")):
        k = KINDS.get(r["EVENT_TYPE"])
        if not k or not r["BEGIN_LAT"]: continue
        la, lo, m = float(r["BEGIN_LAT"]), float(r["BEGIN_LON"]), float(r["MAGNITUDE"] or 0)
        if not (20 < la < 52 and -130 < lo < -60) or (k == "h" and m < 1): continue
        # Local standard time, and how far behind UTC it is: "CST-6"
        t = dt.datetime.strptime(r["BEGIN_DATE_TIME"].title(), "%d-%b-%y %H:%M:%S") + dt.timedelta(hours=int(r["CZ_TIMEZONE"].split("-")[1]))
        day = ((t - dt.timedelta(hours=12)).date() - d0).days
        if not 0 <= day < days: continue
        if k == "t": m = {"2": 2, "3": 3, "4": 4, "5": 5}.get(r["TOR_F_SCALE"][-1:], 0)
        sig = m >= {"t": 2, "h": 2, "w": 65}[k]
        la2, lo2 = float(r["END_LAT"] or 0), float(r["END_LON"] or 0)
        steps = 1
        if k == "t" and la2 > 20 and lo2 < -60 and abs(la2 - la) < 4 and abs(lo2 - lo) < 5: steps = 1 + int(np.hypot(la2 - la, lo2 - lo) * 111 / 5)
        else: la2, lo2 = la, lo
        for i in range(steps + 1 if steps > 1 else 1): yield day, la + (la2 - la) * i / steps, lo + (lo2 - lo) * i / steps, sig


def points(years, d0, days):
    T = np.load("truth.npz")
    tree = cKDTree(xyz(T["lat"], T["lon"]))
    q = np.array([x for y in years for x in reports(y, d0, days)])
    out = np.zeros((2, days, len(T["lat"])), bool)
    for d, s, n in zip(q[:, 0].astype(int), q[:, 3], tree.query_ball_point(xyz(q[:, 1], q[:, 2]), KM)):
        out[0, d, n] = True
        if s: out[1, d, n] = True
    return out


if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    if sys.argv[1:] == ["2026"]:
        ok = os.path.exists(f"{here}/today-frozen.json") and not subprocess.run("git fetch -q && git ls-files --error-unmatch today-frozen.json && git diff --quiet @{u} -- .", shell=True, cwd=here).returncode
        if not ok: raise SystemExit("2026 stays closed: no pushed today-frozen.json")
        a = points([2026], dt.date(2026, 1, 1), 242)
        np.savez_compressed("truth-2026.npz", any=a[0], sig=a[1])
        raise SystemExit
    d0, days = dt.date(2021, 1, 1), (dt.date(2025, 12, 31) - dt.date(2021, 1, 1)).days
    a = points(range(2021, 2026), d0, days)
    np.savez_compressed("truth-today.npz", any=a[0], sig=a[1])
    T, i = np.load("truth.npz"), (d0 - OLD).days
    for name, new, old in (("any", a[0], T["any"][i:i + days]), ("significant", a[1], T["sig"][i:i + days])):
        print(f"{name}, share of points with a report: Storm Events {100*new.mean():.3f} %, SPC {100*old.mean():.3f} %, {100*(new.mean()/old.mean()-1):+.1f} of 100; both {(new&old).sum()}, only Storm Events {(new&~old).sum()}, only SPC {(old&~new).sum()}")
        for y in range(2021, 2026):
            r = slice((dt.date(y, 1, 1) - d0).days, (dt.date(y + 1, 1, 1) - d0).days)
            print(f"  {y}: {100*(new[r].mean()/old[r].mean()-1):+.1f}; Storm Events' points that SPC has too: {100*(new[r]&old[r]).sum()/new[r].sum():.1f} of 100")
