"""
LightningCast's own weights on archived GOES-East pictures: its chance at every place (LIGHTNINGCAST.md).

  <python with tensorflow 2.15> cast.py <weights .h5> <places .npz> <moments .json> <out folder>

places: lat, lon; moments: [[name, second of "now"]]. → one .npy each: at the place, highest within 10 km. The steps are those its package
describes, written anew. Nothing of the package is in this repository.
"""
import datetime as dt
import io
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor

os.environ["TF_CPP_MIN_LOG_LEVEL"] = "3"
import h5py  # noqa: E402
import numpy as np  # noqa: E402
import requests  # noqa: E402
import tensorflow as tf  # noqa: E402

UTC, HOLD = dt.timezone.utc, requests.Session()
EAST19 = dt.datetime(2025, 4, 7, 15, tzinfo=UTC).timestamp()
LIMITS = {"02": (0, 1), "05": (0, 0.75), "13": (190, 320), "15": (190, 320)}
FINE = {"02": 4, "05": 2, "13": 1, "15": 1}


def get(u, **k):
    for n in range(5):
        try:
            r = HOLD.get(u, timeout=120, **k)
            if r.status_code == 200:
                return r
            if r.status_code in (429, 503):
                time.sleep(20)
        except requests.RequestException:
            pass
        time.sleep(2 * n + 1)
    raise OSError(u)


def files(now):
    """The newest picture of which all four files were there at now: (its start, {channel: url}); at most 15 minutes old."""
    got = {}
    for h in {(now - 900) // 3600 * 3600, now // 3600 * 3600}:
        w, base = dt.datetime.fromtimestamp(h, UTC), f"https://noaa-goes{19 if h >= EAST19 - 3599 else 16}.s3.amazonaws.com/"
        for c in LIMITS:
            x = get(base, params={"list-type": 2, "prefix": f"ABI-L1b-RadC/{w:%Y/%j/%H}/OR_ABI-L1b-RadC-M6C{c}_"}).text
            for k, u in re.findall(r"<Key>([^<]*)</Key><LastModified>([^<]*)<", x):
                s = re.search(r"_s(\d{13})", k)[1]
                t, up = dt.datetime.strptime(s, "%Y%j%H%M%S").replace(tzinfo=UTC).timestamp(), dt.datetime.fromisoformat(u.replace("Z", "+00:00")).timestamp()
                up = up if up < t + 86400 else t + 240
                if now - 900 <= t and up <= now:
                    got.setdefault(round(t / 60), {})[c] = (t, base + k)  # the channels of one picture begin some tenths of a second apart
    full = [k for k, v in got.items() if len(v) == 4]
    return (got[max(full)]["13"][0], {c: u for c, (_, u) in got[max(full)].items()}) if full else None


def channel(url, c, box):
    n, (a, b, l, r) = FINE[c], box
    with h5py.File(io.BytesIO(get(url).content), "r") as d:
        cut = np.s_[a * n : b * n, l * n : r * n]
        v = d["Rad"]
        raw, q = v[cut], d["DQF"][cut]
        rad = raw.astype(np.float32) * np.float32(v.attrs["scale_factor"][0]) + np.float32(v.attrs["add_offset"][0])
        bad = (raw == v.attrs["_FillValue"][0]) | (q == 1) | (q >= 3) | (q < 0)
        if n > 1:
            x = rad * d["kappa0"][()]
        else:
            f1, f2, b1, b2 = (np.float32(d[k][()]) for k in ("planck_fk1", "planck_fk2", "planck_bc1", "planck_bc2"))
            x = (f2 / np.log(f1 / np.maximum(rad, 1e-3) + 1) - b1) / b2
        grid = [(float(d[k].attrs["add_offset"][0]), float(d[k].attrs["scale_factor"][0])) for k in ("y", "x")]
    yy, xx = (np.arange(u * n, w * n) * s + o for (o, s), u, w in ((grid[0], a, b), (grid[1], l, r)))
    sky = beyond(xx[None, :], yy[:, None])
    bad &= ~sky
    x[sky] = 0  # as its package does it
    share = bad.mean()
    if 0 < share <= 0.01:
        from scipy.ndimage import distance_transform_edt

        i = distance_transform_edt(bad, return_distances=False, return_indices=True)
        x = x[tuple(i)]
    lo, hi = LIMITS[c]
    return np.clip(np.round((x - lo) / (hi - lo) * 255.9999), 0, 255).astype(np.uint8), share, grid


def beyond(x, y):
    """Scan angles that look past the Earth."""
    A, B, D = 6378137.0, 6356752.31414, 35786023.0 + 6378137.0
    k = np.cos(y) ** 2 + (A / B * np.sin(y)) ** 2
    return (D * np.cos(x) * np.cos(y)) ** 2 < k * (D * D - A * A)


def seen(lat, lon, km=9.0):
    """The scan angles under which GOES-East (75.0° W) shows a point so many km above the ground."""
    A, B, D = 6378137.0, 6356752.31414, 35786023.0 + 6378137.0
    la, lo = np.radians(lat), np.radians(lon + 75.0)
    e2 = 1 - B * B / A / A
    n, h = A / np.sqrt(1 - e2 * np.sin(la) ** 2), km * 1000
    X, Y, Z = (n + h) * np.cos(la) * np.cos(lo), (n + h) * np.cos(la) * np.sin(lo), (n * (1 - e2) + h) * np.sin(la)
    sx, sy, sz = D - X, -Y, Z
    return np.arcsin(-sy / np.sqrt(sx * sx + sy * sy + sz * sz)), np.arctan(sz / sx)


Y0, X0, STEP, BOX = 0.128212, -0.101332, 5.6e-5, (1500, 2500)  # the first pixel's middle and the size of the lower-48 picture, 2 km


def pixels(lat, lon):
    x, y = seen(lat, lon)
    return np.clip(np.rint((Y0 - y) / STEP).astype(int), 0, BOX[0] - 1), np.clip(np.rint((x - X0) / STEP).astype(int), 0, BOX[1] - 1)


def run(net, x, tile=320, edge=48):
    """The network over the picture in overlapping tiles (2 km pixels); the edges of a tile are thrown away."""
    h, w = x["13"].shape
    out = np.zeros((h, w), np.float32)
    for a in range(0, h, tile):
        for l in range(0, w, tile):
            a0, a1, l0, l1 = max(a - edge, 0), min(a + tile + edge, h), max(l - edge, 0), min(l + tile + edge, w)
            c = lambda k: x[k][a0 * FINE[k] : a1 * FINE[k], l0 * FINE[k] : l1 * FINE[k]].astype(np.float32)[None, ..., None]
            p = net([tf.constant(c("02")), tf.constant(c("05")), tf.constant(np.concatenate([c("13"), c("15")], -1))]).numpy()[0, ..., 0]
            out[a : a + tile, l : l + tile] = p[a - a0 : a - a0 + tile, l - l0 : l - l0 + tile]
    return out


if __name__ == "__main__":
    weights, places, moments, out = sys.argv[1:5]
    os.makedirs(out, exist_ok=True)
    model = tf.keras.models.load_model(weights, compile=False)
    net = tf.function(lambda v: model(v, training=False), reduce_retracing=True)
    P = np.load(places)
    lat, lon = P["lat"], P["lon"]
    own = pixels(lat, lon)
    d = np.arange(-10, 10.1, 1.5)
    around = [pixels(lat + n / 111.195, lon + e / 111.195 / np.cos(np.radians(lat))) for n in d for e in d if n * n + e * e <= 100]
    r, c = np.concatenate([i for i, _ in around]), np.concatenate([j for _, j in around])
    box = (max(r.min() - 48, 0) // 16 * 16, min((r.max() + 64) // 16 * 16, 1488), max(c.min() - 48, 0) // 16 * 16, min((c.max() + 64) // 16 * 16, 2496))
    print("box", box, flush=True)
    with ThreadPoolExecutor(4) as ex:
        for name, now in json.load(open(moments)):
            if os.path.exists(f"{out}/{name}.npy"):
                continue
            s = time.time()
            f = files(now)
            if f is None:
                print(name, "no picture", flush=True)
                continue
            got = dict(zip(f[1], ex.map(lambda k: channel(f[1][k], k, box), f[1])))
            load = time.time() - s
            worst = max(g[1] for g in got.values())
            (y0, dy), (x0, dx) = got["13"][2]
            assert abs(y0 - Y0) < 1e-4 and abs(x0 - X0) < 1e-4 and abs(dx - STEP) < 1e-9, (y0, x0, dx)
            if worst > 0.01:
                print(name, "picture bad", worst, flush=True)
                continue
            full = np.zeros(BOX, np.float32)
            full[box[0] : box[1], box[2] : box[3]] = run(net, {k: g[0] for k, g in got.items()})
            top = np.max([full[i, j] for i, j in around], 0)
            np.save(f"{out}/{name}.part.npy", np.stack([full[own], top]).astype(np.float32))
            os.rename(f"{out}/{name}.part.npy", f"{out}/{name}.npy")
            print(name, "picture", round(now - f[0]), "s old, bad", round(float(worst), 5), "highest", round(float(top.max()), 2), "over 50%:", int((top >= 0.5).sum()), "places;", round(load), "s loading,", round(time.time() - s), "s", flush=True)
