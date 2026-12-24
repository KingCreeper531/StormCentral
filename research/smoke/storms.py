"""Step 4: the storms. Every full hour 19 to 02 UTC, radar over 29-49N, 105-72W.
A storm: touching pixels (0.01 degree) with 40 dBZ or more at the height of -10C, at least 20 of them.
For each: size, highest 50 and 30 dBZ echo, largest hail size (MESH) within 3 km, and the flashes the
lightning mapper saw within 10 km (nearest storm) in the 6 minutes around the radar's time."""
import sys, csv, functools, io, h5py
from concurrent.futures import ProcessPoolExecutor
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from common import *

OUT = WORK + "/storms"
PROD = {"z10": "Reflectivity_-10C_00.50", "et50": "EchoTop_50_00.50", "et30": "EchoTop_30_00.50", "mesh": "MESH_00.50"}
HOURS = range(19, 27)
R0, C0 = 600, 2500                     # row of 49N, column of 105W (grid starts at 54.995N, 129.995W)
SH = (2000, 3300)
COLS = ["hour", "lat", "lon", "area", "zmax", "et50", "et30", "mesh", "flashes", "bigflash", "minute"]


def mrms(prod, when):
    """The file nearest to the full hour (up to 6 minutes later) and its time."""
    for h, pick in ((when, 0), (when - dt.timedelta(hours=1), -1)):
        K = ls(MRMS, f"CONUS/{prod}/{h:%Y%m%d}/MRMS_{prod}_{h:%Y%m%d-%H}{'0' if pick == 0 else '5'}")
        if K:
            t = dt.datetime.strptime(K[pick][-24:-9], "%Y%m%d-%H%M%S")
            if abs((t - when).total_seconds()) <= 360:
                b = get(f"{MRMS}/{K[pick]}")
                if b:
                    return grib(gzip.decompress(b))[R0:R0 + SH[0], C0:C0 + SH[1]], t
    return None, None


@functools.lru_cache(4)
def glmlist(B, q):
    return ls(B, f"GLM-L2-LCFA/{q:%Y/%j/%H}/")


def glm(t):
    """Flashes from 3 minutes before to 3 minutes after."""
    a, b = t - dt.timedelta(minutes=3), t + dt.timedelta(minutes=3)
    B = "https://noaa-goes%s.s3.amazonaws.com" % ("16" if t < dt.datetime(2025, 4, 7) else "19")
    out, n = [], 0
    for q in sorted({a.replace(minute=0, second=0), b.replace(minute=0, second=0)}):
        for k in glmlist(B, q):
            s = dt.datetime.strptime(k.split("_s")[1][:13], "%Y%j%H%M%S")
            if a - dt.timedelta(seconds=10) <= s < b - dt.timedelta(seconds=10):
                r = get(f"{B}/{k}")
                if not r:
                    continue
                with h5py.File(io.BytesIO(r)) as f:
                    ok = f["flash_quality_flag"][:] == 0
                    v = f["flash_area"]
                    ar = v[:].astype("u2") * v.attrs["scale_factor"][0] + v.attrs["add_offset"][0]
                    out.append(np.c_[f["flash_lat"][:], f["flash_lon"][:], ar][ok])
                n += 1
    return (np.concatenate(out) if out else np.zeros((0, 3))), n


def snap(when):
    g, t = {}, None
    for k, p in PROD.items():
        g[k], tk = mrms(p, when)
        if g[k] is None or g[k].shape != SH:
            return None
        t = t or tk
        if abs((tk - t).total_seconds()) > 130:
            return None
    lab, n = nd.label(g["z10"] >= 40, np.ones((3, 3)))
    if n == 0:
        return np.zeros((0, len(COLS)))
    size = np.bincount(lab.ravel())
    keep = np.where(size[1:] >= 20)[0] + 1
    new = np.zeros(n + 1, "i4")
    new[keep] = np.arange(1, len(keep) + 1)
    lab = new[lab]
    N = len(keep)
    if N == 0:
        return np.zeros((0, len(COLS)))
    pts = np.argwhere(lab > 0)
    pl = lab[pts[:, 0], pts[:, 1]]
    lat, lon = 48.995 - .01 * pts[:, 0], -104.995 + .01 * pts[:, 1]
    km = np.c_[lat * 111.2, lon * 111.2 * np.cos(np.radians(39))]
    cos = np.cos(np.radians(39))
    out = np.zeros((N, len(COLS)))
    out[:, 0] = (when.hour - 12) % 24 + 12
    c = np.bincount(pl, minlength=N + 1)[1:]
    out[:, 1] = np.bincount(pl, lat, N + 1)[1:] / c
    out[:, 2] = np.bincount(pl, lon, N + 1)[1:] / c
    out[:, 3] = c * 1.112 ** 2 * np.cos(np.radians(out[:, 1]))          # km2
    out[:, 4] = nd.maximum(g["z10"], lab, np.arange(1, N + 1))
    tree = cKDTree(km)
    for j, k in ((5, "et50"), (6, "et30"), (7, "mesh")):               # the highest value within 3 km of the storm
        q = np.argwhere(g[k] > 0)
        if len(q):
            xy = np.c_[(48.995 - .01 * q[:, 0]) * 111.2, (-104.995 + .01 * q[:, 1]) * 111.2 * cos]
            d, i = tree.query(xy, distance_upper_bound=3)
            ok = np.isfinite(d)
            np.maximum.at(out[:, j], pl[i[ok]] - 1, g[k][q[ok, 0], q[ok, 1]])
    fl, nf = glm(t)
    if nf < 15:
        out[:, 8:10] = np.nan
    else:
        d, i = tree.query(np.c_[fl[:, 0] * 111.2, fl[:, 1] * 111.2 * cos], distance_upper_bound=10)
        ok = np.isfinite(d)
        out[:, 8] = np.bincount(pl[i[ok]] - 1, minlength=N) * 18 / nf
        out[:, 9] = np.bincount(pl[i[ok]] - 1, fl[ok, 2], minlength=N) / np.maximum(out[:, 8], 1) / 1e6
    out[:, 10] = (t - when).total_seconds() / 60
    return out


def one(d):
    p = f"{OUT}/{d}.npy"
    if os.path.exists(p):
        return 0
    r, bad = [], 0
    for h in HOURS:
        s = snap(dt.datetime.fromisoformat(d) + dt.timedelta(hours=h))
        if s is None:
            bad += 1
        else:
            r.append(s)
    r = np.concatenate(r) if r else np.zeros((0, len(COLS)))
    dark = len(set(r[np.isnan(r[:, 8]), 0]))                      # hours without the lightning mapper
    np.save(p, r)
    with open(p + ".hours", "w") as f:
        f.write(f"{bad} {dark}")
    return bad + dark


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    part, n = sys.argv[1], int(sys.argv[2])
    closed_door(part)
    J = [r["day"] for r in csv.DictReader(open("days.csv")) if r["part"] == part]
    if len(sys.argv) > 3:                                          # "again": days with missing hours are loaded once more
        J = [d for d in J if not os.path.exists(f"{OUT}/{d}.npy") or not os.path.exists(f"{OUT}/{d}.npy.hours")
             or open(f"{OUT}/{d}.npy.hours").read() != "0 0"]
        for d in J:
            if os.path.exists(f"{OUT}/{d}.npy"):
                os.remove(f"{OUT}/{d}.npy")
    with ProcessPoolExecutor(n) as p:
        r = list(p.map(one, J, chunksize=1))
    print("done", len(J), "hours missing (radar or lightning)", sum(r), [j for j, x in zip(J, r) if x])
