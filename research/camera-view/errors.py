"""How far beside the real storm would a marker in a camera picture stand? python3 errors.py <folder with the storm lists>
Storm lists: IEM, nexrad_storm_attrs.py?fmt=csv, one radar and one storm day a file (README.md)."""
import csv, glob, math, os, sys
from datetime import datetime
from collections import defaultdict
import numpy as np
rng = np.random.default_rng(5); MI = 1.609344; R = 6371.0; K = 1.852 / 60
SIZE = 10.0  # km: the width of a storm's core
def load(f):
    out = []
    for r in csv.DictReader(open(f)):
        t = datetime.strptime(r["VALID"], "%Y%m%d%H%M").timestamp() / 60
        out.append(dict(t=t, id=r["STORM_ID"], lat=float(r["LAT"]), lon=float(r["LON"]), rng=float(r["RANGE"]), top=float(r["TOP"]), d=float(r["DRCT"]), kt=float(r["SKNT"]), dbz=float(r["MAX_DBZ"])))
    return out
def xy(a, b):  # b seen from a, km east and north
    return np.array([(b["lon"] - a["lon"]) * 111.195 * math.cos(math.radians((a["lat"] + b["lat"]) / 2)), (b["lat"] - a["lat"]) * 111.195])
pct = lambda v: "  ".join(f"{np.percentile(np.abs(v), q):5.1f}" for q in (50, 80, 90, 95))
files = {os.path.basename(f)[:-4]: load(f) for f in sorted(glob.glob(sys.argv[1] + "/*.csv"))}
print("1. The storm's place some minutes after its scan, against where the radar then saw it. km: half, 80, 90, 95 of 100 within")
moved, still = defaultdict(list), defaultdict(list)
for cells in files.values():
    by = defaultdict(list)
    for c in cells: by[c["id"]].append(c)
    for v in by.values():
        v.sort(key=lambda c: c["t"])
        for i, a in enumerate(v):
            if a["kt"] <= 0 or a["rng"] > 230 or a["dbz"] < 45: continue
            p = a
            for b in v[i + 1:]:
                if b["t"] - p["t"] > 8: break  # the name was given to another storm
                p = b; m = b["t"] - a["t"]
                if m > 21: break
                h = math.radians(a["d"] + 180); go = np.array([math.sin(h), math.cos(h)]) * a["kt"] * K * m
                key = 5 if 3 <= m <= 6.5 else 10 if 8 <= m <= 12 else 15 if 13 <= m <= 17 else 20 if 18 <= m <= 21 else None
                if key: moved[key].append(xy(a, b) - go); still[key].append(xy(a, b))
for k in (5, 10, 15, 20):
    print(f"   {k:2} min  moved on: {pct(np.hypot(*np.array(moved[k]).T))}   left where it was: {pct(np.hypot(*np.array(still[k]).T))}   n={len(moved[k])}")
print("2. The same storm by two radars (GLD, UEX), within 2 minutes")
dp, dt = [], []
for a in files["gld19"]:
    if a["dbz"] < 50 or a["rng"] > 230: continue
    near = [(np.hypot(*xy(a, b)), b) for b in files["uex19"] if abs(a["t"] - b["t"]) <= 2 and b["rng"] < 230 and b["dbz"] >= 50]
    if near:
        d, b = min(near, key=lambda x: x[0])
        if d < 12: dp.append(xy(a, b)); dt.append(a["top"] - b["top"])
print(f"   place, km: {pct(np.hypot(*np.array(dp).T))}   echo top, thousand ft: {pct(dt)}   n={len(dp)}")
print("3. Direction, degrees off at the storm's distance. Scan 10 minutes old, storm moved on; half / 90 of 100 within")
COMP = {"none": 0, "good, 5": 5, "usual, 15": 15, "bad, 30": 30}
E10 = np.array(moved[10]); S10 = np.array(still[10]); N = 200000
def side(E, km):
    a = rng.uniform(0, 2 * np.pi, N); u = np.c_[np.sin(a), np.cos(a)]
    e = E[rng.integers(len(E), size=N)]
    along, across = (e * u).sum(1), e[:, 0] * u[:, 1] - e[:, 1] * u[:, 0]
    return np.degrees(np.arctan2(across, np.maximum(km + along, .5)))
for mi in (5, 10, 15, 20, 30, 40, 60):
    km = mi * MI; half = math.degrees(math.atan(SIZE / 2 / km)); row = []
    for name, m in COMP.items():
        # "mean error m": a bell curve's average distance from 0 is 0.8 of its spread
        e = side(E10, km) + rng.normal(0, m / .798 if m else 0, N)
        row.append(f"{name}: {np.median(abs(e)):4.1f}/{np.percentile(abs(e), 90):4.1f}, on it {100 * np.mean(abs(e) < half):3.0f}%")
    s = side(S10, km)
    print(f"   {mi:2} mi, storm {2 * half:4.1f} wide | " + " | ".join(row) + f" | not moved on, no compass error {np.median(abs(s)):.1f}/{np.percentile(abs(s), 90):.1f}")
print("4. Does it name the right storm? Marker nearer in direction to its own storm than to any other (45 dBZ and more, up to 60 miles)")
scenes = []
for cells in files.values():
    ts = sorted({c["t"] for c in cells})
    for t in rng.choice(ts, 60, replace=False):
        now = [c for c in cells if c["t"] == t and c["dbz"] >= 45 and c["rng"] < 230]
        if len(now) >= 2: scenes.append(now)
bins = {15: [], 30: [], 50: []}
for now in scenes:
    for _ in range(40):
        a = now[rng.integers(len(now))]; ang = rng.uniform(0, 2 * np.pi); d0 = rng.uniform(10, 60) * MI
        me = dict(lat=a["lat"] + d0 * math.cos(ang) / 111.195, lon=a["lon"] + d0 * math.sin(ang) / 111.195 / math.cos(math.radians(a["lat"])))
        pol = [(np.hypot(*p), math.degrees(math.atan2(*p))) for p in (xy(me, c) for c in now)]
        i = next(k for k, c in enumerate(now) if c is a)
        gap = min([abs((b - pol[i][1] + 180) % 360 - 180) for k, (d, b) in enumerate(pol) if k != i and d < 60 * MI] or [180])
        bins[15 if d0 < 20 * MI else 30 if d0 < 40 * MI else 50].append((d0, gap))
for k, v in bins.items():
    v = np.array(v); j = rng.integers(len(v), size=N); pos = np.array([1.0]); out = []
    for name, m in COMP.items():
        e = np.abs(side(E10, float(np.mean(v[:, 0]))) + rng.normal(0, m / .798 if m else 0, N)); out.append(f"{name}: {100 * np.mean(e < v[j, 1] / 2):3.0f}%")
    print(f"   {'10-20' if k == 15 else '20-40' if k == 30 else '40-60'} mi: next storm {np.median(v[:, 1]):.0f} degrees away (half of them) | " + " | ".join(out))
print("5. Height above the horizon, degrees (flat ground, light bent by 1/7 of the Earth's curve)")
up = lambda h, d, re=R * 7 / 6: math.degrees(math.atan2((R + 0) and (h - d * d / (2 * re)), d))
for mi in (5, 10, 15, 30, 60):
    km = mi * MI; f = lambda kft: up(kft * .3048, km)
    print(f"   {mi:2} mi: top 30 kft {f(30):4.1f}, 45 kft {f(45):4.1f}, 55 kft {f(55):4.1f}; curve takes {math.degrees(math.atan(km / (2 * R))):.2f}, bent light gives back {math.degrees(math.atan(km / (2 * R))) / 7:.2f}; 45 kft and 5 kft wrong: {f(50) - f(45):.1f}; place 3 km wrong: {up(45 * .3048, km - 3) - f(45):.1f}")
print("6. The place of the phone wrong by 100 m, 2 km: " + "; ".join(f"{mi} mi {math.degrees(.1 / mi / MI):.1f}, {math.degrees(2 / mi / MI):.1f}" for mi in (5, 15, 30, 60)))
