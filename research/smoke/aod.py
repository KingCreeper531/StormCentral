"""Second eye on the smoke: GOES's measured haze (AOD at 550 nm, good and medium quality pixels, clear sky only) at 17 UTC, on the 24 km blocks."""
import sys, csv, io, h5py
from concurrent.futures import ProcessPoolExecutor
from common import *

H = 35786023.0; RE, RP = 6378137.0, 6356752.31414


def scan2ll(x, y, lon0):
    a = np.sin(x) ** 2 + np.cos(x) ** 2 * (np.cos(y) ** 2 + RE ** 2 / RP ** 2 * np.sin(y) ** 2)
    b = -2 * (H + RE) * np.cos(x) * np.cos(y)
    q = b * b - 4 * a * ((H + RE) ** 2 - RE ** 2)
    r = (-b - np.sqrt(np.where(q > 0, q, np.nan))) / (2 * a)
    sx, sy, sz = r * np.cos(x) * np.cos(y), -r * np.sin(x), r * np.cos(x) * np.sin(y)
    return (np.degrees(np.arctan(RE ** 2 / RP ** 2 * sz / np.hypot(H + RE - sx, sy))),
            lon0 - np.degrees(np.arctan(sy / (H + RE - sx))))


def one(d):
    t = dt.date.fromisoformat(d)
    B = "https://noaa-goes%s.s3.amazonaws.com" % ("16" if t < dt.date(2025, 4, 7) else "19")
    out = np.full((2, NY, NX), np.nan, "f4")
    K = ls(B, f"ABI-L2-AODC/{t:%Y/%j}/17/")
    b = get(f"{B}/{K[len(K) // 2]}") if K else None
    if b is None:
        return out
    with h5py.File(io.BytesIO(b)) as f:
        a, q = f["AOD"], f["DQF"][:]
        raw = a[:].astype("u2")
        v = raw * a.attrs["scale_factor"][0] + a.attrs["add_offset"][0]
        v[(q > 1) | (raw == 65535)] = np.nan
        sc = lambda k: f[k][:].astype("f8") * f[k].attrs["scale_factor"][0] + f[k].attrs["add_offset"][0]
        x, y = np.meshgrid(sc("x"), sc("y"))
        p = f["goes_imager_projection"].attrs["longitude_of_projection_origin"]
        la, lo = scan2ll(x, y, float(np.ravel(p)[0]))
    ok = np.isfinite(v) & np.isfinite(la)
    i, j = ll2ij(la[ok], lo[ok])
    i, j = np.floor(i / BLK).astype(int), np.floor(j / BLK).astype(int)
    g = (i >= 0) & (i < NY) & (j >= 0) & (j < NX)
    n = np.bincount(i[g] * NX + j[g], minlength=NY * NX)
    m = np.bincount(i[g] * NX + j[g], v[ok][g], NY * NX)
    out[0] = np.where(n >= 10, m / np.maximum(n, 1), np.nan).reshape(NY, NX)
    out[1] = n.reshape(NY, NX)
    return out


if __name__ == "__main__":
    D = [str(d) for d in days()][int(sys.argv[1]):int(sys.argv[2])]
    with ProcessPoolExecutor(int(sys.argv[3])) as p:
        r = np.array(list(p.map(one, D)))
    np.savez_compressed(f"{WORK}/aod_{sys.argv[1]}.npz", days=np.array(D), aod=r[:, 0], n=r[:, 1])
    print("done", len(D), "empty", int(np.isnan(r[:, 0]).all((1, 2)).sum()))
