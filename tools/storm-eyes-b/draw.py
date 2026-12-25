"""Loads one storm's scans from NOAA's free store and draws its two pictures. python draw.py list.csv OUT NUMBER...
Only sweeps that began in the storm's half hour are used. The pictures carry the storm's number and minutes before the end, no date, radar or place."""
import csv, datetime as dt, io, re, sys, urllib.request, warnings
import numpy as np
warnings.filterwarnings("ignore")
import pyart
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import median_filter

STORE = "https://unidata-nexrad-level2.s3.amazonaws.com/"
LOW = 2.05
UTC = dt.timezone.utc

def get(url):
    for k in range(4):
        try:
            return urllib.request.urlopen(url, timeout=90).read()
        except Exception as e:
            err = e
    raise err

def files(radar, a, b):
    out = []
    for day in sorted({(a - dt.timedelta(minutes=12)).date(), b.date()}):
        x = get(f"{STORE}?list-type=2&prefix={day:%Y/%m/%d}/{radar}/").decode()
        for k in re.findall(r"<Key>([^<]+)", x):
            m = re.search(r"(\d{8}_\d{6})(_V\d\d)?(\.gz)?$", k)
            if m:
                t = dt.datetime.strptime(m[1], "%Y%m%d_%H%M%S").replace(tzinfo=UTC)
                if a - dt.timedelta(minutes=12) <= t <= b:
                    out.append((t, k))
    return [k for _, k in sorted(out)]

def ramp(stops):
    xs = [s[0] for s in stops]; cs = np.array([[int(s[1][i:i + 2], 16) for i in (1, 3, 5)] for s in stops], float)
    return lambda v: np.stack([np.interp(v, xs, cs[:, i]) for i in range(3)], -1)

COLORS = {
    "reflectivity": ramp([(0, "#101418"), (10, "#2b4a63"), (20, "#2f8fbf"), (25, "#20b060"), (35, "#0c7a20"), (40, "#f5e020"), (47, "#f09010"), (52, "#e02010"), (60, "#a00010"), (65, "#e040e0"), (75, "#ffffff")]),
    "velocity": ramp([(-50, "#ffffff"), (-38, "#60f0ff"), (-25, "#00c060"), (-12, "#006a30"), (-1, "#1c2c22"), (1, "#30201c"), (12, "#7a1010"), (25, "#e02020"), (38, "#ffa040"), (50, "#ffff80")]),
    "spectrum_width": ramp([(0, "#101010"), (4, "#404060"), (7, "#3070c0"), (10, "#e0c020"), (14, "#f04020"), (20, "#ffffff")]),
    "cross_correlation_ratio": ramp([(0.4, "#ffffff"), (0.7, "#e040c0"), (0.82, "#4050e0"), (0.9, "#20b0c0"), (0.95, "#70d060"), (0.98, "#c09020"), (1.03, "#702010")]),
}
SHORT = {"reflectivity": "REF", "velocity": "VEL", "spectrum_width": "SW", "cross_correlation_ratio": "CC"}

class Sweep:
    pass

def sweeps(data, a, b):
    try:
        r = pyart.io.read_nexrad_archive(io.BytesIO(data))
    except Exception as e:
        print("   not read:", str(e)[:80]); return
    base = dt.datetime.fromisoformat(r.time["units"].split("since ")[1].replace("Z", "+00:00"))
    for i in range(r.nsweeps):
        s, e = r.get_start_end(i)
        el = float(np.median(r.elevation["data"][s:e + 1]))
        t = base + dt.timedelta(seconds=float(r.time["data"][s:e + 1].min()))
        if el > LOW or not a <= t <= b:
            continue
        one = r.extract_sweeps([i])
        o = Sweep(); o.t, o.el = t, el
        o.lat, o.lon = float(r.latitude["data"][0]), float(r.longitude["data"][0])
        order = np.argsort(one.azimuth["data"]); o.az = one.azimuth["data"][order]; o.rng = one.range["data"] / 1000
        o.f = {}
        for k in SHORT:
            d = one.fields.get(k)
            if d is None: continue
            d = np.ma.filled(d["data"].astype(float), np.nan)
            if np.isfinite(d).sum() < 500: continue
            if k == "velocity":
                try:
                    g = pyart.filters.GateFilter(one); g.exclude_invalid("velocity"); g.exclude_masked("velocity")
                    v = pyart.correct.dealias_region_based(one, vel_field="velocity", gatefilter=g, keep_original=False)["data"]
                    o.raw = d[order]
                    d = np.ma.filled(v.astype(float), np.nan)
                except Exception as x:
                    print("   not unfolded:", str(x)[:60])
                o.nyq = float(np.median(one.instrument_parameters["nyquist_velocity"]["data"]))
            o.f[k] = d[order]
        if o.f: yield o

def km(lat0, lon0, lat, lon):
    return (lon - lon0) * 111.32 * np.cos(np.radians((lat + lat0) / 2)), (lat - lat0) * 110.95

def look(o, k, cx, cy, wide, px, move):
    h = wide / 2; q = (np.arange(px) + 0.5) / px * wide - h
    x, y = np.meshgrid(cx + q, cy - q); rng = np.hypot(x, y); az = np.degrees(np.arctan2(x, y)) % 360
    j = np.searchsorted(o.az, az) % len(o.az); p = (j - 1) % len(o.az)
    near = lambda i: np.abs((o.az[i] - az + 180) % 360 - 180)
    j = np.where(near(p) < near(j), p, j); bad = near(j) > 1.2
    step = o.rng[1] - o.rng[0]; g = np.round((rng / np.cos(np.radians(o.el)) - o.rng[0]) / step).astype(int)
    bad |= (g < 0) | (g >= len(o.rng)); v = o.f[k][j, np.clip(g, 0, len(o.rng) - 1)]
    if k == "velocity": v = v - (move[0] * x + move[1] * y) / np.maximum(rng, 0.1)
    out = COLORS[k](np.nan_to_num(v)); out[~np.isfinite(v) | bad] = (62, 62, 66)
    return out.astype(np.uint8)

def couplet(o, cx, cy):
    """The largest cyclonic difference within 5 km: (m/s, km apart, km from the place)."""
    v = median_filter(np.nan_to_num(o.f["velocity"], nan=1e4), (1, 3)); v[v > 500] = np.nan; v[~np.isfinite(o.f["velocity"])] = np.nan
    r0 = np.hypot(cx, cy); best = (0, 0, 0)
    gates = np.where(np.abs(o.rng - r0) < 5)[0]
    if not len(gates): return best
    for g in gates:
        x, y = o.rng[g] * np.sin(np.radians(o.az)), o.rng[g] * np.cos(np.radians(o.az)); d = np.hypot(x - cx, y - cy)
        for i in np.where(d < 5)[0]:
            for n in range(1, 40):
                j = (i + n) % len(o.az); apart = o.rng[g] * np.radians((o.az[j] - o.az[i]) % 360)
                if apart > 2.5: break
                dv = v[j, g] - v[i, g]
                if dv > best[0]: best = (float(dv), float(apart), float((d[i] + d[j]) / 2))
    return best

def font(n): return ImageFont.load_default(n)

def draw(row, out):
    n = int(row["number"]); T = lambda s: dt.datetime.strptime(s, "%Y-%m-%d %H:%M").replace(tzinfo=UTC)
    a, b = T(row["scans_from_utc"]), T(row["scans_to_utc"]); move = float(row["moves_east_ms"]), float(row["moves_north_ms"])
    allof = []
    for k in files(row["radar"], a, b):
        allof += list(sweeps(get(STORE + k), a, b))
    if not allof: print(n, "NOTHING"); return
    allof.sort(key=lambda o: o.t)
    ex, ey = km(allof[0].lat, allof[0].lon, float(row["lat"]), float(row["lon"]))
    place = lambda t: (ex - move[0] * (b - t).total_seconds() / 1000, ey - move[1] * (b - t).total_seconds() / 1000)
    ago = lambda t: f"-{(b - t).total_seconds() / 60:.1f}"
    lowest = min(o.el for o in allof); vel = [o for o in allof if "velocity" in o.f and o.el < lowest + 0.2]
    def beside(o, k):
        c = [p for p in allof if k in p.f and abs(p.el - o.el) < 0.2 and abs((p.t - o.t).total_seconds()) < 100]
        return min(c, key=lambda p: abs((p.t - o.t).total_seconds())) if c else None
    def tile(o, k, wide, px, text):
        p = beside(o, k)
        im = Image.new("RGB", (px, px), (30, 30, 30))
        if p:
            cx, cy = place(p.t); im = Image.fromarray(look(p, k, cx, cy, wide, px, move)); d = ImageDraw.Draw(im); m = px / 2
            for s in (-1, 1): d.line([(m + s * px * 0.035, m), (m + s * px * 0.06, m)], fill="white"); d.line([(m, m + s * px * 0.035), (m, m + s * px * 0.06)], fill="white")
            r = 5 / wide * px; d.ellipse([m - r, m - r, m + r, m + r], outline=(150, 150, 150))
            u = np.array([-cx, cy]) / np.hypot(cx, cy); c = np.array([m, m]) + u * m * 0.8; d.line([tuple(c), tuple(c + u * m * 0.15)], fill="white", width=3)  # toward the radar
        ImageDraw.Draw(im).text((4, 2), text, fill="white", font=font(max(12, px // 22)), stroke_width=2, stroke_fill="black")
        return im
    lines = []
    for o in vel:
        cx, cy = place(o.t); dist = np.hypot(cx, cy); o.c = couplet(o, cx, cy); high = dist * np.sin(np.radians(o.el)) + dist ** 2 / (2 * 8495)
        lines.append(f"{ago(o.t)} min: {o.c[0]:.0f} m/s over {o.c[1]:.1f} km, {o.c[2]:.1f} km off; beam {high:.1f} km up, {dist:.0f} km away, nyq {o.nyq:.0f}")
    pick = [vel[i] for i in sorted(set(np.linspace(0, len(vel) - 1, min(8, len(vel))).round().astype(int)))]
    px = 250; im = Image.new("RGB", (px * len(pick), px * 4))
    for i, o in enumerate(pick):
        for j, (k, w) in enumerate([("reflectivity", 40), ("velocity", 20), ("spectrum_width", 20), ("cross_correlation_ratio", 20)]):
            im.paste(tile(o, k, w, px - 2, f"#{n} {ago(o.t)} {SHORT[k]}" + (f" {o.c[0]:.0f}" if k == "velocity" else "")), (i * px, j * px))
    im.save(f"{out}/{n:02d}-a.png")
    ends = []
    for el in sorted({round(o.el, 1) for o in allof if "velocity" in o.f}):
        c = [o for o in allof if "velocity" in o.f and abs(o.el - el) < 0.06]
        if c and all(abs(c[-1].el - e.el) > 0.15 for e in ends): ends.append(c[-1])
    px = 440; im = Image.new("RGB", (px * 4, px * len(ends[:3])))
    for i, o in enumerate(ends[:3]):
        for j, (k, w) in enumerate([("reflectivity", 30), ("velocity", 15), ("spectrum_width", 15), ("cross_correlation_ratio", 15)]):
            im.paste(tile(o, k, w, px - 2, f"#{n} {ago(o.t)} {o.el:.1f} deg {SHORT[k]} {w} km"), (j * px, i * px))
    im.save(f"{out}/{n:02d}-b.png")
    open(f"{out}/{n:02d}.txt", "w").write(f"#{n}\n" + "\n".join(lines) + "\n"); print(n, len(vel), "sweeps", flush=True)

if __name__ == "__main__":
    rows = {int(r["number"]): r for r in csv.DictReader(open(sys.argv[1]))}
    for n in map(int, sys.argv[3:]):
        try: draw(rows[n], sys.argv[2])
        except Exception as e: print(n, "FAILED", repr(e)[:150], flush=True)
