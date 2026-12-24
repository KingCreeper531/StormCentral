"""Step 3: the air before the storms. HRRR's analysis at 17, 19, 21, 23 UTC on 24 km blocks.
Storms at 19+20 get 17's, 21+22 get 19's, 23+00 get 21's, 01+02 get 23's: always 2 or 3 hours older than the storm."""
import sys, csv
from concurrent.futures import ProcessPoolExecutor
from common import *

W = {"mlcape": "CAPE:90-0 mb", "mucape": "CAPE:255-0 mb", "sbcape": "CAPE:surface", "mlcin": "CIN:90-0 mb",
     "cape3": "CAPE:0-3000 m", "us6": "VUCSH:0-6000 m", "vs6": "VVCSH:0-6000 m", "srh3": "HLCY:3000-0 m",
     "pwat": "PWAT:entire", "z0c": "HGT:0C isotherm", "t500": "TMP:500 mb", "t700": "TMP:700 mb", "u700": "UGRD:700 mb",
     "v700": "VGRD:700 mb", "t2": "TMP:2 m", "td2": "DPT:2 m", "zs": "HGT:surface", "td700": "DPT:700 mb",
     "col": "COLMD:entire atm", "sfc": "MASSDEN:8 m", "refc": "REFC:entire"}
NAMES = list(W)
OUT = WORK + "/env"


def one(a):
    d, h = a
    p = f"{OUT}/{d}_{h}.npy"
    if os.path.exists(p):
        return 0
    f = hrrr(dt.datetime.fromisoformat(d) + dt.timedelta(hours=h), W)
    if not f or len(f) < 19:
        return 1
    g = np.full((len(W), NY, NX), np.nan, "f4")
    for i, k in enumerate(NAMES):
        if k in f:
            g[i] = block(f[k], np.nanmax if k == "refc" else np.nanmean)
    g[NAMES.index("col")] *= 1e6
    g[NAMES.index("sfc")] *= 1 if d < "2022" else 1e9          # 2021's files hold ug/m3 already times a wrong factor, see README
    np.save(p, g)
    return 0


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    part = sys.argv[1]
    closed_door(part)
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 4
    J = [(r["day"], h) for r in csv.DictReader(open("days.csv")) if part in (r["part"], "all") for h in (17, 19, 21, 23)]
    with ProcessPoolExecutor(n) as p:
        r = list(p.map(one, J, chunksize=4))
    print("done", len(J), "missing", [j for j, x in zip(J, r) if x])
