"""One moment of the test on the common grid: satellite, lightning and radar. python fetch.py OUT SET [limit]"""
import datetime as D, gzip, os, re, sys, tempfile, time, urllib.request, urllib.parse
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
import numpy as np, h5py, eccodes

GOES, MRMS = "https://noaa-goes19.s3.amazonaws.com/", "https://noaa-mrms-pds.s3.amazonaws.com/"
STEP, N, S_, W, E_ = 0.04, 37.0, 14.0, -118.0, -79.0
LAT = np.arange(N - STEP / 2, S_, -STEP)
LON = np.arange(W + STEP / 2, E_, STEP)
CH = [7, 8, 10, 11, 13, 15]
FIRST, LAST = D.datetime(2025, 4, 8), D.datetime(2026, 12, 26)
MIN = D.timedelta(minutes=1)

def moments(which):
    out = []
    for i in range((LAST - FIRST).days + 1):
        c, d = divmod(i, 12)
        day = FIRST + D.timedelta(days=i)
        if which.removesuffix("45").removesuffix("90") == {0: "train", 3: "train", 6: "choose", 9: "test"}.get(d):
            out += [day + D.timedelta(hours=h, minutes=45) for h in range(c % 2, 24, 2)] if which in ("test", "choose45") else [day + D.timedelta(hours=h, minutes=90 if which == "train90" else 0) for h in range(c % 3, 24 if which != "train90" else 22, 3)]
    return out

def get(url):
    for k in range(5):
        try:
            with urllib.request.urlopen(url, timeout=60) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404: raise
            err = e
        except Exception as e: err = e
        time.sleep(2 ** k)
    raise err

def keys(bucket, prefix):
    return re.findall(r"<Key>([^<]+)</Key>", get(f"{bucket}?list-type=2&prefix={urllib.parse.quote(prefix)}").decode())

def hours(a, b):
    h = a.replace(minute=0, second=0, microsecond=0)
    while h <= b:
        yield h
        h += D.timedelta(hours=1)

def stamp(key, mark):
    m = re.search(rf"_{mark}(\d{{13}})", key)
    return D.datetime.strptime(m[1], "%Y%j%H%M%S")

def goes(folder, a, b, mark="c"):
    """Files that were finished (`c`) between a and b, oldest first."""
    ks = [k for h in hours(a - 10 * MIN, b) for k in keys(GOES, f"{folder[0]}/{h:%Y/%j/%H}/{folder[1]}")]
    return sorted((stamp(k, mark), k) for k in ks if a < stamp(k, mark) <= b)

def nc(blob):
    return h5py.File(__import__("io").BytesIO(blob), "r")

LONG, LATG = np.meshgrid(LON, LAT)
def look(lon, lat, h, p):
    """Scan angles at which the satellite sees a point h km above the ground."""
    r = np.pi / 180; req, rpol, H, l0 = p
    phi = np.arctan((rpol / req) ** 2 * np.tan(lat * r)); e2 = 1 - (rpol / req) ** 2
    rc = rpol / np.sqrt(1 - e2 * np.cos(phi) ** 2) + h * 1000
    sx = H - rc * np.cos(phi) * np.cos((lon - l0) * r); sy = -rc * np.cos(phi) * np.sin((lon - l0) * r); sz = rc * np.sin(phi)
    return np.arcsin(-sy / np.sqrt(sx * sx + sy * sy + sz * sz)), np.arctan(sz / sx)

def height(t):
    """A cloud top's height in km, guessed from its temperature."""
    return np.clip((295 - np.nan_to_num(t, nan=295)) / 6.8, 0, 16)

def sample(f, h, name="CMI"):
    v = f[name]; a = v.attrs; g = f["goes_imager_projection"].attrs
    p = tuple(float(np.ravel(x)[0]) for x in (g["semi_major_axis"], g["semi_minor_axis"], g["perspective_point_height"] + g["semi_major_axis"], g["longitude_of_projection_origin"]))
    x, y = look(LONG, LATG, h, p)
    ax = lambda n: (float(np.ravel(f[n].attrs["scale_factor"])[0]), float(np.ravel(f[n].attrs["add_offset"])[0]), f[n][0])
    sx, ox, x0 = ax("x"); sy, oy, y0 = ax("y")
    i = np.rint((y - oy) / sy - y0).astype(int); j = np.rint((x - ox) / sx - x0).astype(int)
    raw = v[:].astype(np.uint16) if v.dtype == np.int16 and "_Unsigned" in a else v[:]; ok = (i >= 0) & (j >= 0) & (i < raw.shape[0]) & (j < raw.shape[1])
    q = raw[np.clip(i, 0, raw.shape[0] - 1), np.clip(j, 0, raw.shape[1] - 1)]
    out = q.astype(np.float32) * np.ravel(a["scale_factor"])[0] + np.ravel(a["add_offset"])[0]
    return np.where(ok & (q != np.ravel(a["_FillValue"]).astype(raw.dtype)[0]), out, np.nan)

def unsigned(f, n):
    v = f[n]; a = v.attrs; x = v[:]
    if x.dtype == np.int16: x = x.astype(np.uint16)
    return x * float(np.ravel(a.get("scale_factor", 1))[0]) + float(np.ravel(a.get("add_offset", 0))[0])

def count(lat, lon):
    i = np.floor((N - lat) / STEP).astype(int); j = np.floor((lon - W) / STEP).astype(int)
    ok = (i >= 0) & (j >= 0) & (i < len(LAT)) & (j < len(LON))
    out = np.zeros((len(LAT), len(LON)), np.float32); np.add.at(out, (i[ok], j[ok]), 1)
    return np.minimum(out, 255).astype(np.uint8)

def radar(t):
    """The highest dBZ in each cell: 0 for nothing, 255 where no radar looks."""
    ks = [(abs((D.datetime.strptime(re.search(r"(\d{8}-\d{6})", k)[1], "%Y%m%d-%H%M%S") - t).total_seconds()), k) for k in keys(MRMS, f"CONUS/MergedReflectivityQCComposite_00.50/{t:%Y%m%d}/MRMS_MergedReflectivityQCComposite_00.50_{t:%Y%m%d-%H}")]
    d, k = min(ks); assert d <= 180, "no radar"
    g = eccodes.codes_new_from_message(gzip.decompress(get(MRMS + k)))
    v = eccodes.codes_get_values(g).reshape(3500, 7000); eccodes.codes_release(g)
    # MRMS: 55 to 20 north, 130 to 60 west, 0.01 degrees. South of 20 there is none.
    r0, c0 = round((55 - N) / 0.01), round((W + 130) / 0.01)
    v = v[r0:, c0:c0 + 4 * len(LON)]; rows = v.shape[0] // 4
    m = v[:rows * 4].reshape(rows, 4, len(LON), 4).max((1, 3))
    out = np.full((len(LAT), len(LON)), 255, np.uint8); out[:rows] = np.where(m < -900, 255, np.clip(m, 0, 80))
    return out

def moment(t, out):
    path = f"{out}/{t:%Y%m%d%H%M}.npz"
    if os.path.exists(path): return "there"
    with ThreadPoolExecutor(12) as ex:
        now = ex.submit(goes, ("ABI-L2-CMIPC", "OR_ABI-L2-CMIPC-M6C13"), t - 45 * MIN, t)
        rad = ex.submit(radar, t)
        flashes = [k for _, k in goes(("GLM-L2-LCFA", "OR_"), t - 10 * MIN, t)]
        c13 = now.result(); newest = c13[-1][0]; assert t - newest <= 12 * MIN, "no picture"
        scan = stamp(c13[-1][1], "s")
        back = [min(c13, key=lambda k: abs(stamp(k[1], "s") - (scan - m * MIN))) for m in (15, 30)]
        others = {c: ex.submit(keys, GOES, f"ABI-L2-CMIPC/{scan:%Y/%j/%H}/OR_ABI-L2-CMIPC-M6C{c:02d}_G19_s{scan:%Y%j%H%M}") for c in CH if c != 13}
        want = {c: v.result()[0] for c, v in others.items()} | {13: c13[-1][1], "a": back[0][1], "b": back[1][1]}
        blobs = {c: ex.submit(get, GOES + k) for c, k in want.items()}
        light = list(ex.map(lambda k: get(GOES + k), flashes)); blobs = {c: b.result() for c, b in blobs.items()}; rad = rad.result()
    f13 = nc(blobs[13]); h = height(sample(f13, 0.0)); h = height(sample(f13, h))
    pics = np.stack([sample(nc(blobs[c]), h) for c in CH + ["a", "b"]])
    la, lo, ga, go = [], [], [], []
    for b in light:
        f = nc(b)
        if len(f["flash_lat"]): la.append(f["flash_lat"][:]); lo.append(f["flash_lon"][:])
        if len(f["group_lat"]): ga.append(f["group_lat"][:]); go.append(f["group_lon"][:])
    cat = lambda x: np.concatenate(x) if x else np.zeros(0)
    np.savez_compressed(path + ".tmp.npz", sat=np.where(np.isnan(pics), 0, np.clip((pics - 170) * 1.5, 1, 255)).astype(np.uint8), flash=count(cat(la), cat(lo)), group=count(cat(ga), cat(go)), radar=rad, files=len(light), scan=f"{scan:%Y%m%d%H%M%S}")
    os.replace(path + ".tmp.npz", path)
    return "ok"

def safe(a):
    try: return a[0], moment(*a)
    except Exception as e: return a[0], f"{type(e).__name__}: {e}"

if __name__ == "__main__":
    out, which = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
    assert which != "test" or os.environ.get("OPEN_TEST") == "1", "the test days are opened once, at the end"
    todo = moments(which)
    if len(sys.argv) > 3: todo = todo[:: max(1, len(todo) // int(sys.argv[3]))][: int(sys.argv[3])]
    t0 = time.time()
    with ProcessPoolExecutor(int(os.environ.get("JOBS", 3))) as ex:
        for n, r in enumerate(as_completed([ex.submit(safe, (t, out)) for t in todo]), 1):
            t, s = r.result()
            if s not in ("ok", "there") or n % 50 == 0: print(n, len(todo), t, s, f"{time.time() - t0:.0f}s", flush=True)
