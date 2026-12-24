"""
Can the skyline tell which way a phone looked? REAL ground heights (the open Terrarium elevation tiles the app's own map
uses), MADE-UP phones. The skyline is worked out from the heights, the phone's version gets trees, a position error and
picture noise, and the direction is looked for within 60 degrees either way of a compass that's up to 20 degrees off.
"""
import io, json, os, sys, urllib.request
import numpy as np
from PIL import Image

Z, KM = 12, 25
PLACES = {  # lat, lon: open country, no one's home is meant
    "flat: El Reno, Oklahoma": (35.49, -97.98), "flat: Dodge City, Kansas": (37.75, -100.02),
    "rolling: Manhattan, Kansas": (39.10, -96.60), "hills: LaGrange, Wyoming": (41.65, -104.20),
    "ridges: Chattanooga, Tennessee": (35.05, -85.25),
}
CACHE = sys.argv[1]  # a folder outside the repository


def tile(x, y):
    p = f"{CACHE}/{Z}-{x}-{y}.png"
    if not os.path.exists(p):
        with urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png", timeout=30) as r:
            open(p, "wb").write(r.read())
    a = np.asarray(Image.open(p).convert("RGB"), float)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


def ground(lat, lon):
    n = 2 ** Z
    X = lambda lo: (lo + 180) / 360 * n
    Y = lambda la: (1 - np.arcsinh(np.tan(np.radians(la))) / np.pi) / 2 * n
    d = KM / 111.2
    x0, x1 = int(X(lon - d / np.cos(np.radians(lat)))), int(X(lon + d / np.cos(np.radians(lat))))
    y0, y1 = int(Y(lat + d)), int(Y(lat - d))
    H = np.vstack([np.hstack([tile(x, y) for x in range(x0, x1 + 1)]) for y in range(y0, y1 + 1)])

    def at(e, nn):  # metres east and north of the place
        la, lo = lat + nn / 111200, lon + e / (111200 * np.cos(np.radians(lat)))
        c, r = np.clip((X(lo) - x0) * 256, 0, H.shape[1] - 1.01), np.clip((Y(la) - y0) * 256, 0, H.shape[0] - 1.01)
        i, j = r.astype(int), c.astype(int)
        a, b = r - i, c - j
        return (H[i, j] * (1 - b) + H[i, j + 1] * b) * (1 - a) + (H[i + 1, j] * (1 - b) + H[i + 1, j + 1] * b) * a
    return at


DIST = np.geomspace(60, KM * 950, 160)
AZ = np.arange(0, 360, 0.2)
W = 15  # 3 degrees


def skyline(at, e, n, trees=None):
    a = np.radians(AZ)[:, None]
    h = at(e + DIST * np.sin(a), n + DIST * np.cos(a)) - DIST ** 2 / (2 * 6371000 * 4 / 3 * 0.87)
    if trees is not None:
        h = h + trees
    return np.degrees(np.arctan2(h - at(np.array([e]), np.array([n])) - 1.6, DIST)).max(1)


def one(place):
    name, (lat, lon) = place
    rng = np.random.default_rng(1)
    at, out, rough = ground(lat, lon), {}, []
    for wood, every in (("no trees", None), ("a row of trees every 4 km", 4000), ("a row of trees every km", 1000)):
        errs, sure = [], []
        for _ in range(40):
            e, n = rng.uniform(-6000, 6000, 2)
            t = None
            if every:  # rows and patches 5 to 15 m high and 3 degrees wide, on average that far apart, not on any map
                patch = rng.random((len(AZ) // W, len(DIST))) < np.gradient(DIST) / every * (DIST > 100)
                t = np.repeat(patch, W, 0) * np.repeat(rng.uniform(5, 15, (len(AZ) // W, len(DIST))), W, 0)
            seen = skyline(at, e, n, t) + rng.normal(0, 0.03, len(AZ))
            de, dn = rng.normal(0, 10 / np.sqrt(2), 2)
            told = skyline(at, e + de, n + dn)
            rough.append(np.std(told))
            true = rng.integers(0, 1800)
            half = 150  # 60 degrees across
            part = seen[(true + np.arange(-half, half)) % 1800]
            comp = true + int(np.clip(rng.normal(0, 50), -100, 100))
            tries = np.arange(-300, 301)
            S = told[(comp + tries[:, None] + np.arange(-half, half)) % 1800]
            d = S - part
            miss = np.abs(d - np.median(d, 1, keepdims=True)).mean(1)  # the phone's tilt isn't known
            errs.append(abs(((comp + tries[miss.argmin()] - true + 900) % 1800) - 900) / 5)
        out[wood] = dict(right_within_1_degree=float(np.mean(np.array(errs) <= 1)), median_error=float(np.median(errs)), p90=float(np.quantile(errs, 0.9)))
    out["skyline_varies_by_degrees"] = round(float(np.mean(rough)), 2)
    return name, out


if __name__ == "__main__":
    from multiprocessing import Pool
    with Pool(3) as p:
        out = dict(p.map(one, PLACES.items()))
    for k, v in out.items():
        print(k, v["skyline_varies_by_degrees"], *(f"| {w}: {x['right_within_1_degree']:.0%} right, usual miss {x['median_error']:.1f} deg" for w, x in v.items() if isinstance(x, dict)))
    os.makedirs("results", exist_ok=True)
    json.dump(dict(note="real ground heights, made-up phones and trees; 40 places each; right = within 1 degree", rows=out), open("results/skyline.json", "w"), indent=1)
