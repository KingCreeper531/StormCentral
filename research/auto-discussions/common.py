"""What every scoring script shares: the grid, the reports, the areas, the scores. See RULES.md."""
import csv, glob, gzip, json, math, os, struct, zipfile
from datetime import datetime, timedelta, timezone
from functools import lru_cache
import numpy as np
from scipy import ndimage

S = os.environ["AD_DATA"]  # folder with obs/, choose/, proof/ (never in git)
ROWS, COLS, KM = 176, 299, 18
MIN_SQUARES = math.ceil(10_000 / KM**2)
WINDOW = (timedelta(hours=2), timedelta(hours=7))
ISSUED = timedelta(minutes=75)
SEASONS = {"spring": (3, 4, 5), "summer": (6, 7, 8), "autumn": (9, 10, 11), "winter": (12, 1, 2)}

_R, _d = 6371229.0, math.pi / 180
_n = math.sin(38.5 * _d)
_F = math.cos(38.5 * _d) * math.tan(math.pi / 4 + 38.5 * _d / 2) ** _n / _n
def _plane(lat, lon):
    rho = _R * _F / np.tan(math.pi / 4 + np.asarray(lat) * _d / 2) ** _n
    th = _n * (np.asarray(lon) + 97.5) * _d
    return rho * np.sin(th), _R * _F / math.tan(math.pi / 4 + 38.5 * _d / 2) ** _n - rho * np.cos(th)
_x0, _y0 = _plane(21.138123, -122.719528)
def to_grid(lat, lon):
    """Column and row (squares, whole number = middle of a square)."""
    x, y = _plane(lat, lon)
    return ((x - _x0) / 3000 - 2.5) / 6, ((y - _y0) / 3000 - 2.5) / 6
def lonlat():
    c, r = np.meshgrid(np.arange(COLS), np.arange(ROWS))
    x, y = (c * 6 + 2.5) * 3000 + _x0, (r * 6 + 2.5) * 3000 + _y0
    y = _R * _F / math.tan(math.pi / 4 + 38.5 * _d / 2) ** _n - y
    return np.arctan2(x, y) / _n / _d - 97.5, (2 * np.arctan((_R * _F / np.hypot(x, y)) ** (1 / _n)) - math.pi / 2) / _d

@lru_cache
def land():
    from shapely.geometry import shape
    import shapely
    lon, lat = lonlat()
    return shapely.contains_xy(shape(json.load(open(f"{S}/obs/land.json"))), lon, lat)

def when(s): return datetime.strptime(s[:12], "%Y%m%d%H%M").replace(tzinfo=timezone.utc)

@lru_cache
def reports(year):
    """Severe reports of the lower 48 as (time, kind, col, row), repeats dropped."""
    out, seen = [], {}
    for r in csv.DictReader(open(f"{S}/obs/lsr{year}.csv", newline="", errors="replace")):
        try: mag = float(r["MAG"])
        except (ValueError, TypeError): mag = 0
        k = r["TYPECODE"]
        if not (k in ("T", "D") or (k == "H" and mag >= 1) or (k == "G" and mag >= 58)): continue
        t = when(r["VALID"]); c, w = to_grid(float(r["LAT"]), float(r["LON"]))
        if not (0 <= c < COLS - 1 and 0 <= w < ROWS - 1): continue
        if r["STATE"] in ("AK", "HI", "PR", "GU", "VI", "AS"): continue
        k = "W" if k in "GD" else k
        near = seen.setdefault(k, [])
        near[:] = [n for n in near if t - n[0] <= timedelta(minutes=10)]
        if any(math.hypot(c - n[1], w - n[2]) * KM < 5 for n in near): continue
        near.append((t, c, w)); out.append((t, k, float(c), float(w)))
    return sorted(out)

def reports_between(a, b, kinds="THW"):
    import bisect
    rs = []
    for y in {a.year, b.year}:
        if os.path.exists(f"{S}/obs/lsr{y}.csv"): rs += reports(y)
    # The yearly files overlap by a few hours at New Year.
    rs = sorted(set(rs)) if a.year != b.year else rs
    i = bisect.bisect_left(rs, (a,)); j = bisect.bisect_left(rs, (b,))
    return [r for r in rs[i:j] if r[1] in kinds]

_disc = [(dr, dc) for dr in range(-4, 5) for dc in range(-4, 5)]
def hits(rs, km=40):
    g = np.zeros((ROWS, COLS), bool); lim = km / KM
    for _, _, c, r in rs:
        c0, r0 = round(c), round(r)
        for dr, dc in _disc:
            if math.hypot(c0 + dc - c, r0 + dr - r) <= lim and 0 <= r0 + dr < ROWS and 0 <= c0 + dc < COLS: g[r0 + dr, c0 + dc] = True
    return g & land()

_eight = np.ones((3, 3))
def areas(marks):
    """Labels of the connected groups that are large enough, and how many."""
    lab, n = ndimage.label(marks & land(), _eight)
    if n == 0: return lab, 0
    size = np.bincount(lab.ravel()); keep = np.flatnonzero(size >= MIN_SQUARES); keep = keep[keep > 0]
    new = np.zeros(n + 1, int); new[keep] = np.arange(1, len(keep) + 1)
    return new[lab], len(keep)

def score_run(marks, rs, hit):
    """The counts of one run: squares marked and hit, marked, hit; reports found, all; areas right, all."""
    lab, n = areas(marks); m = lab > 0
    inside = [lab[round(r), round(c)] for _, _, c, r in rs]
    return np.array([(m & hit).sum(), m.sum(), hit.sum(), sum(i > 0 for i in inside), len(rs), len({i for i in inside if i > 0}), n], float)

def summary(t):
    """Scores from summed counts (last axis)."""
    t = np.asarray(t, float); a, m, h, f, r, g, n = np.moveaxis(t, -1, 0)
    with np.errstate(all="ignore"):
        return {"csi": a / (m + h - a), "found": f / r, "right": g / n, "nothing": 1 - a / m, "areas": n, "drawn": m}

def by_day(counts, days):
    ds = sorted(set(days)); idx = {d: i for i, d in enumerate(ds)}
    out = np.zeros((len(ds),) + counts.shape[1:]); np.add.at(out, [idx[d] for d in days], counts); return out

def interval(day_counts, fn, n=1000, seed=1):
    """90 % interval of fn(summed counts), drawing whole days again."""
    rng = np.random.default_rng(seed); k = len(day_counts)
    v = [fn(np.tensordot(np.bincount(rng.integers(0, k, k), minlength=k), day_counts, 1)) for _ in range(n)]
    return np.nanpercentile(v, [5, 95])

@lru_cache
def layer_names(folder="choose"):
    return [(l["name"], l["step"]) for l in json.load(open(f"{S}/{folder}/layers.json"))["layers"]]

def load(path):
    names = layer_names(os.path.basename(os.path.dirname(path)))
    d = np.frombuffer(gzip.open(path).read(), "<i2").reshape(len(names), ROWS, COLS)
    return {n: np.where(d[i] == -32768, np.nan, d[i] * np.float32(s)).astype(np.float32) for i, (n, s) in enumerate(names)}

def runs(folder):
    """(time of the run, its convective day, file), without those that lack a radar file."""
    f = f"{S}/{folder}-missing.txt"; gone = set(open(f).read().split()) if os.path.exists(f) else set(); out = []
    for p in sorted(glob.glob(f"{S}/{folder}/*.bin.gz")):
        t = datetime.strptime(os.path.basename(p)[:10], "%Y%m%d%H").replace(tzinfo=timezone.utc)
        if f"{t:%Y%m%d%H}" in gone: continue
        out.append((t, (t - timedelta(hours=12)).strftime("%Y%m%d"), p))
    return out

@lru_cache
def discussions(year):
    """SPC's discussions about severe storms, those on watches in effect too: issued, until, polygon (col, row), before any watch or not."""
    z = zipfile.ZipFile(f"{S}/obs/mcd{year}.zip"); name = [n[:-4] for n in z.namelist() if n.endswith(".shp")][0]
    d, s = z.read(name + ".dbf"), z.read(name + ".shp")
    n, h, w = struct.unpack("<IHH", d[4:12]); out, at = [], 100
    from shapely.geometry import Polygon
    for i in range(n):
        size = struct.unpack(">i", s[at + 4:at + 8])[0] * 2; b = s[at + 8:at + 8 + size]; at += 8 + size
        rec = d[h + i * w:h + i * w + w].decode("latin1")
        about = rec.upper()
        if not ("SEVERE POTENTIAL" in about or "TORNADO WATCH" in about or "THUNDERSTORM WATCH" in about) or struct.unpack("<i", b[:4])[0] == 0: continue
        parts, pts = struct.unpack("<ii", b[36:44]); xy = np.frombuffer(b[44 + 4 * parts:44 + 4 * parts + 16 * pts], "<f8").reshape(-1, 2)
        first = struct.unpack("<ii", b[44:52])[1] if parts > 1 else pts
        c, r = to_grid(xy[:first, 1], xy[:first, 0])
        out.append((when(rec[1:13]), when(rec[13:25]), Polygon(np.c_[c, r]).buffer(0), "SEVERE POTENTIAL" in about))
    return out

@lru_cache
def watches(year):
    from shapely.geometry import shape
    from shapely.ops import transform
    out = []
    for f in json.load(open(f"{S}/obs/ww{year}.geojson"))["features"]:
        p = f["properties"]; g = transform(lambda x, y: to_grid(y, x), shape(f["geometry"]))
        out.append((when(p["ISSUE"]), when(p["EXPIRE"]), g.buffer(0), p["TYPE"]))
    return out

def squares_in(poly):
    import shapely
    out = np.zeros((ROWS, COLS), bool)
    if poly.is_empty: return out
    a, b, x, y = poly.bounds; a, b, x, y = max(0, int(a)), max(0, int(b)), min(COLS - 1, int(x) + 1), min(ROWS - 1, int(y) + 1)
    if a > x or b > y: return out
    c, r = np.meshgrid(np.arange(a, x + 1), np.arange(b, y + 1)); out[b:y + 1, a:x + 1] = shapely.contains_xy(poly, c, r); return out & land()

def climatology():
    """Share of days a square is hit, by writing (12, 15, ... 9 UTC) and 5-day step of the year, from 2011 to 2020."""
    f = f"{S}/obs/climatology.npy"
    if not os.path.exists(f):
        g = np.zeros((8, 73, ROWS, COLS), np.float32); d = datetime(2011, 1, 1, tzinfo=timezone.utc)
        while d.year < 2021:
            for k in range(8):
                t = d + timedelta(hours=12 + 3 * k); rs = reports_between(t + WINDOW[0], t + WINDOW[1])
                if rs: g[k, min(72, (d.timetuple().tm_yday - 1) // 5)] += hits(rs)
            d += timedelta(days=1)
        ln = ndimage.gaussian_filter(land().astype(np.float32), 4) + 1e-6
        for k in range(8):
            g[k] = ndimage.gaussian_filter(ndimage.gaussian_filter1d(g[k], 3, axis=0, mode="wrap"), (0, 4, 4)) / 50 / ln
        np.save(f, g)
    return np.load(f)

def composites(L):
    """Supercell and significant tornado parameter (fixed layer), the higher of the two hours."""
    out = []
    for h in (2, 5):
        sh = np.hypot(L[f"su_{h}"], L[f"sv_{h}"]); lcl = np.clip(125 * (L[f"t2_{h}"] - L[f"td2_{h}"]), 0, None)
        scp = L[f"mucape_{h}"] / 1000 * np.clip(L[f"srh3_{h}"], 0, None) / 50 * np.where(sh < 10, 0, np.clip(sh / 20, 0, 1))
        stp = (L[f"sbcape_{h}"] / 1500 * np.clip((2000 - lcl) / 1000, 0, 1) * np.clip(L[f"srh1_{h}"], 0, None) / 150
               * np.where(sh < 12.5, 0, np.clip(sh / 20, 0, 1.5)) * np.clip((200 + L[f"sbcin_{h}"]) / 150, 0, 1))
        out.append((scp, stp))
    return np.maximum(out[0][0], out[1][0]), np.maximum(out[0][1], out[1][1])
