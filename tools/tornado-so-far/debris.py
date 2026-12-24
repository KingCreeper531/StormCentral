"""
Debris at path 1's storms, in every lowest scan of the nearest weather radar (Level III: N0G velocity, N0B reflectivity, N0C correlation).

  python debris.py <newer-days.parquet> <days.txt> <out folder> [processes]

A row: storm, start and upload of the last of its files, km from the radar to the storm, rotation speed (m/s) and turning at the gate that
turns most within 7 km of where the storm's tornado usually is (`at_tornado` of the common judge), and within 3 km of that gate: `area`, km² with
correlation below 0.80 and 30 dBZ or more; `low`, lowest correlation (middle of 3 gates along the beam) at 30 dBZ or more. The two other files are
only read where the rotation is 15 m/s or more. Files are thrown away after reading.
"""
import datetime as dt
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", "tornado-look")]
import radar  # noqa: E402
import sweep  # noqa: E402

KM, UTC = 111.195, dt.timezone.utc
CALC_S, OLD_S, LOWEST = 40, 12 * 60, 0.01
VROT, CC, DBZ, AROUND = 15.0, 0.80, 30.0, 3.0
RADARS = json.load(open(os.path.join(HERE, "..", "tornado-look", "radars.json")))


def window(s, az, far, margin):
    """Beams (sorted), gates, distance from the radar, angle and distance from a place, for the part of a scan around it."""
    g, step = s["gate_km"], 360 / len(s["az"])
    j0, j1 = max(int((far - margin) / g), int(2 / g)), min(int((far + margin) / g) + 1, s["v"].shape[1])
    half = min(np.degrees(margin / max(far, 1)), 170)
    da = (s["az"] - az + 180) % 360 - 180
    b = np.flatnonzero(abs(da) <= half)
    b = b[np.argsort(da[b])]
    if j1 - j0 < 10 or len(b) < 3 or np.diff(da[b]).max() > step * 2.5:
        return None
    km, a = (np.arange(j0, j1) + 0.5) * g, np.radians(da[b])[:, None]
    return b, slice(j0, j1), km, a, np.hypot(km * np.cos(a) - far, km * np.sin(a))


def turning(s, az, far):
    """(rotation speed, turning ×1000, azimuth, km) of the gate that turns most within 7 km."""
    w = window(s, az, far, 13)
    if w is None:
        return None
    b, js, km, a, dist = w
    step = np.radians(360 / len(s["az"]))
    v = sweep.three(s["v"][b, js])
    sh = sweep.slope(v, km, step)
    z = np.where((dist <= 7) & np.isfinite(sh), sh, -np.inf)
    i, j = np.unravel_index(z.argmax(), z.shape)
    if not np.isfinite(z[i, j]):
        return None
    if z[i, j] <= 0:
        return 0.0, 0.0, np.nan, np.nan
    n, u = max(int(round(3 / (km[j] * step))), 1), int(round(1.5 / s["gate_km"]))
    by = slice(max(j - u, 0), j + u + 1)
    return (np.nanmax(v[i : i + n + 1, by]) - np.nanmin(v[max(i - n, 0) : i + 1, by])) / 2, z[i, j] * 1000, s["az"][b[i]], km[j]


def debris(z, c, az, far):
    """(km² of low correlation with echo within 3 km, lowest correlation with echo there)"""
    w = window(c, az, far, 5)
    if w is None:
        return np.nan, np.nan
    b, js, km, a, dist = w
    cc = c["v"][b, js]
    # Each correlation gate takes the reflectivity of the nearest beam at the same distance.
    d = abs((z["az"][None, :] - c["az"][b][:, None] + 180) % 360 - 180)
    at = np.minimum((km / z["gate_km"]).astype(int), z["v"].shape[1] - 1)
    e = z["v"][d.argmin(1)][:, at]
    ok = (dist <= AROUND) & np.isfinite(cc) & (e >= DBZ)
    if not ok.any():
        return 0.0, np.nan
    size = c["gate_km"] * km * np.radians(360 / len(c["az"]))
    m = sweep.three(np.where(ok, cc, np.nan))
    return float((size * (ok & (cc < CC) & (cc > 0.2))).sum()), float(np.nanmin(m)) if np.isfinite(m).any() else np.nan


def moved(la, lo, east, north, back):
    """5 km behind and 3.7 right of the listed place, `back` seconds earlier."""
    v = np.hypot(east, north)
    e, n = (east / v, north / v) if v > 1 else (0.0, 0.0)
    x, y = 3.7 * n - 5 * e - east * back / 1000, -5 * n - 3.7 * e - north * back / 1000
    return la + y / KM, lo + x / (KM * np.cos(np.radians(la)))


def bearing(la0, lo0, la, lo):
    x, y = (lo - lo0) * KM * np.cos(np.radians((la + la0) / 2)), (la - la0) * KM
    return np.degrees(np.arctan2(x, y)) % 360, np.hypot(x, y)


def day(args):
    d, name, folder = args
    begin = time.time()
    t = d.t.to_numpy(float)
    col = {c: d[c].to_numpy(float) for c in ("lat", "lon", "east", "north")}
    storm = d.storm.to_numpy()
    S = sorted(RADARS)
    P = np.array([RADARS[s][:2] for s in S], float)
    far = np.hypot((col["lat"][:, None] - P[:, 0]) * KM, (col["lon"][:, None] - P[:, 1]) * KM * np.cos(np.radians(col["lat"]))[:, None])
    near = np.argsort(far, 1)[:, :2]
    stamps = lambda a: {dt.datetime.fromtimestamp(x, UTC).date() for x in (a.min() - OLD_S, a.max())}
    get3 = lambda k: radar.level3_files(k[0], k[1], k[2])
    with ThreadPoolExecutor(24) as ex:
        keys = sorted({(S[j], c, u) for j in np.unique(near[:, 0]) for c in ("N0G", "N0B", "N0C") for u in stamps(t[near[:, 0] == j])})
        lists = {}
        for (s, c, _), got in zip(keys, ex.map(get3, keys)):
            lists.setdefault((s, c), {}).update(got)
        # Nearest radar; the second nearest within 150 km where the nearest one has no file that day.
        use = near[:, 0].copy()
        dead = [j for j in np.unique(use) if not lists.get((S[j], "N0G"))]
        for j in dead:
            use[use == j] = near[use == j, 1]
        more = sorted({(S[j], c, u) for j in np.unique(use) if (S[j], "N0G") not in lists for c in ("N0G", "N0B", "N0C") for u in stamps(t[use == j])})
        for (s, c, _), got in zip(more, ex.map(get3, more)):
            lists.setdefault((s, c), {}).update(got)
        jobs = []
        for j in np.unique(use):
            rows = np.flatnonzero((use == j) & (far[:, j] <= 150))
            rows = rows[np.argsort(t[rows], kind="stable")]
            if not len(rows):
                continue
            at = t[rows] - CALC_S
            for start, (key, up) in lists[(S[j], "N0G")].items():
                others = [lists.get((S[j], c), {}).get(start) for c in ("N0B", "N0C")]
                # Where the upload time is lost (copied later) it is the start plus 2 minutes.
                real = lambda u: u if u - start < 86400 else start + 120
                ready = max([real(up), start + 20] + [real(o[1]) for o in others if o])
                a, b = np.searchsorted(at, ready), np.searchsorted(at, start + OLD_S, side="right")
                if a < b:
                    r = rows[a:b]
                    _, one = np.unique(storm[r], return_index=True)
                    jobs.append((S[j], start, ready, key, others, r[one]))

        def load(key):
            for _ in range(3):
                try:
                    r = radar.get(f"{radar.L3}/{key}")
                    return r and r.content
                except RuntimeError:
                    pass

        out, bad = [], 0
        for k in range(0, len(jobs), 200):
            part, second = jobs[k : k + 200], []
            for (s, start, ready, _, others, rows), buf in zip(part, ex.map(lambda j: load(j[3]), part)):
                try:
                    v = sweep.read(buf)
                except Exception:
                    bad += 1
                    continue
                for i in rows:
                    la, lo = moved(col["lat"][i], col["lon"][i], col["east"][i], col["north"][i], t[i] - CALC_S - start)
                    az, km = bearing(*RADARS[s][:2], la, lo)
                    r = turning(v, az, km) if km <= 155 else None
                    if r is None:
                        continue
                    row = [storm[i], s, start, ready, km, r[0], r[1], np.nan, np.nan]
                    out.append(row)
                    if r[0] >= VROT and all(others):
                        second.append((row, others, r[2], r[3]))
            files = sorted({o[0] for _, os_, *_ in second for o in os_})
            got = dict(zip(files, ex.map(load, files)))
            read = {}
            for row, (z, c), az, km in second:
                try:
                    for key in (z[0], c[0]):
                        if key not in read:
                            read[key] = sweep.read(got[key])
                    row[7], row[8] = debris(read[z[0]], read[c[0]], az, km)
                except Exception:
                    bad += 1
    o = pd.DataFrame(out, columns=["storm", "site", "start", "ready", "km", "vrot", "shear", "area", "low"])
    o.to_parquet(f"{folder}/{name}.part", compression="zstd")
    os.rename(f"{folder}/{name}.part", f"{folder}/{name}.parquet")
    return name, len(jobs), bad, len(o), int((o.vrot >= VROT).sum()), int((o.area > 0.5).sum()), round(time.time() - begin)


if __name__ == "__main__":
    table, listed, folder, *n = sys.argv[1:]
    os.makedirs(folder, exist_ok=True)
    d = pd.read_parquet(table, columns=["day", "storm", "known", "lat", "lon", "east", "north", "first"])
    d["day"] = d.day.astype(str)
    d["t"] = d.known.dt.tz_convert(None).astype("datetime64[ms]").astype("int64") / 1000
    d = d[(d["first"] >= LOWEST) & d.day.isin(set(open(listed).read().split()))]
    todo = [(g, x, folder) for x, g in d.groupby("day") if not os.path.exists(f"{folder}/{x}.parquet")]
    todo.sort(key=lambda x: -len(x[0]))
    with Pool(int(n[0]) if n else 4) as p:
        for i, r in enumerate(p.imap_unordered(day, todo)):
            print(i + 1, "/", len(todo), *r, flush=True)
