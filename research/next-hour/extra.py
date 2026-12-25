"""What else is known at the start of a forecast (NEXT.md, 2): extra.py <set> <folder> <hours: a number of random ones a day, as prep.py picks them, or 1,4,7> [scans]

One file per start, <folder>/<day>/x_HH.npz: `x`, a byte per cell of 0.04
degrees for each of FIELDS, and `have`, which of them there were. Needs
eccodes for the weather model's files. With "scans" the scans that prep.py
needs for those starts are fetched as well.
"""
import os, struct, sys, urllib.request
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timedelta
import cv2, numpy as np
import fetch, mrms
from days import SETS

HRRR = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com/"
H, W = 875, 1750
# name: MRMS product, minutes before the start, value of one step, how to shrink
RADAR = {"strongest": ("MergedReflectivityQCComposite_00.50", 0, 0.5, "mean"), "strongest before": ("MergedReflectivityQCComposite_00.50", 20, 0.5, "mean"),
         "column": ("VIL_00.50", 0, 0.3, "mean"), "cold": ("Reflectivity_-20C_00.50", 0, 0.5, "mean"), "lightning": ("NLDN_CG_015min_AvgDensity_00.00", 0, 0.05, "max")}
# name: hours ahead, the line of the index, and the byte for a value
# The start is half past, the run one hour older than the full hour before it: 1, 2 and 3 hours ahead are 30 minutes before the start, 30 and 90 after.
MODEL = {**{f"model rain {n}": (k, ":REFC:entire atmosphere:", lambda v: 2 * v) for k, n in ((1, "before"), (2, "soon"), (3, "later"))},
         "energy": (2, ":CAPE:90-0 mb above ground:", lambda v: v / 25), "lid": (2, ":CIN:90-0 mb above ground:", lambda v: -v), "moisture": (2, ":PWAT:", lambda v: 3 * v),
         "updraft": (2, ":MAXUVV:", lambda v: 40 * np.sqrt(np.maximum(v, 0)))}
FIELDS = [*RADAR, *MODEL]

def radar(day, minute, have):
    """The RADAR fields; `have`: the listings of the day, {product: {second: key}}."""
    for name, (product, before, step, how) in RADAR.items():
        key = fetch.nearest(have[product], (minute - before) * 60)
        if key is None: yield None; continue
        try: img, a, b = mrms.packed(mrms.get(mrms.S3 + key))
        except (ValueError, struct.error): yield None; continue  # now and then a file in the bucket is cut off
        v = cv2.subtract(img, np.full_like(img, round(-a / b)))  # stops at 0
        if how == "max": v = cv2.dilate(v, np.ones((4, 4), np.uint8), anchor=(0, 0))[::4, ::4].astype(np.float32)
        else: v = cv2.resize(v.astype(np.float32), (W, H), interpolation=cv2.INTER_AREA)
        yield np.clip(np.round(v * np.float32(b / step)), 0, 255).astype(np.uint8)

_places = []
def places():
    """Where each cell of ours lies on the model's grid (Lambert, 3 km, from the southwest corner)."""
    if not _places:
        R, phi, lon0 = 6371229.0, np.deg2rad(38.5), 262.5
        n = np.sin(phi); f = np.cos(phi) * np.tan(np.pi / 4 + phi / 2) ** n / n
        def xy(lat, lon):
            r = R * f / np.tan(np.pi / 4 + np.deg2rad(lat) / 2) ** n; t = n * np.deg2rad(lon - lon0)
            return r * np.sin(t), -r * np.cos(t)
        x0, y0 = xy(21.138123, 237.280472)
        lon, lat = np.meshgrid(230 + (np.arange(W) + 0.5) * 0.04, 55 - (np.arange(H) + 0.5) * 0.04)
        x, y = xy(lat, lon); _places.append((((x - x0) / 3000).astype(np.float32), ((y - y0) / 3000).astype(np.float32)))
    return _places[0]

def model(day, hour):
    import eccodes
    run = datetime.strptime(day, "%Y%m%d") + timedelta(hours=hour - 1); index = {}
    for name, (ahead, line, to_byte) in MODEL.items():
        url = f"{HRRR}hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsfcf{ahead:02}.grib2"
        try:
            if ahead not in index: index[ahead] = mrms.get(url + ".idx").decode().splitlines()
            i = next(k for k, l in enumerate(index[ahead]) if line in l); a, b = (int(index[ahead][k].split(":")[1]) for k in (i, i + 1))
            blob = mrms.get(urllib.request.Request(url, headers={"Range": f"bytes={a}-{b - 1}"}))
            h = eccodes.codes_new_from_message(blob)
            assert (eccodes.codes_get(h, "Nx"), eccodes.codes_get(h, "Ny"), eccodes.codes_get(h, "jScansPositively")) == (1799, 1059, 1)
            v = eccodes.codes_get_values(h).reshape(1059, 1799).astype(np.float32); eccodes.codes_release(h)
        except (urllib.error.HTTPError, StopIteration): yield None; continue
        yield np.clip(np.round(cv2.remap(to_byte(v), *places(), cv2.INTER_LINEAR, borderValue=0)), 0, 255).astype(np.uint8)

def one(job):
    root, day, hours, scans = job; bad = []
    cv2.setNumThreads(1); os.makedirs(f"{root}/{day}", exist_ok=True)
    if scans:
        have = mrms.listing(day, fetch.BASE)
        for m in sorted({h * 60 + m for h in hours for m in (0, 10, 20, 30, 40, 50, 60, 74, 90)}):
            p = f"{root}/{day}/{m // 60:02}{m % 60:02}.png"; key = fetch.nearest(have, m * 60)
            if key and not os.path.exists(p): bad.append(fetch.one((key, p, False)))
    todo = [h for h in hours if not os.path.exists(f"{root}/{day}/x_{h:02}.npz")]
    if todo: have = {p: mrms.listing(day, p) for p in {r[0] for r in RADAR.values()}}
    for h in todo:
        try:
            f = [*radar(day, h * 60 + 30, have), *model(day, h)]
            p = f"{root}/{day}/x_{h:02}.npz"
            np.savez_compressed(p + ".tmp.npz", x=np.stack([np.zeros((H, W), np.uint8) if a is None else a for a in f]), have=np.array([a is not None for a in f])); os.replace(p + ".tmp.npz", p)
            if any(a is None for a in f): bad.append(f"{day} {h}: without " + ", ".join(n for n, a in zip(FIELDS, f) if a is None))
        except Exception as e: bad.append(f"{day} {h}: {e!r}")
    return [b for b in bad if b]

if __name__ == "__main__":
    which, root, hours = sys.argv[1:4]
    pick = lambda d: sorted(np.random.default_rng(int(d)).choice(23, int(hours), replace=False).tolist()) if "," not in hours else [int(h) for h in hours.split(",")]
    order = np.random.default_rng(0).permutation(SETS[which]).tolist()  # so that the first days already cover all seasons
    with ProcessPoolExecutor(int(os.environ.get("PROCS", 4))) as p:
        for i, bad in enumerate(p.map(one, [(root, d, pick(d), "scans" in sys.argv) for d in order])):
            for b in bad: print(b, flush=True)
            if i % 10 == 0: print(i, "of", len(order), flush=True)
    print("done")
