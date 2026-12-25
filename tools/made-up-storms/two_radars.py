"""
Is a storm made farther away like a storm that is farther away? The same storm, seen by a near radar and by a far one at once.

  python two_radars.py <learning folder> <out.json> [pairs] [processes]

Moments of the learning days of 2020 to 2022 (no truth is read) whose scan is 30 to 75 km away and for which another radar 95 to 145 km
away began a volume within 2 minutes. The near one is made as far as the far one is, and both are laid on the same square.
Compared: the strongest turning (mean of the five highest points within 8 km), of both tilts, heights of echo and how much of the square has any.
"""
import json
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import far as F
import radar
import scan


def measure(s):
    z = lambda k: np.where(s[k] > 0, (s[k].astype(float) - 1) / 254 * (F.RANGES[k][1] - F.RANGES[k][0]) + F.RANGES[k][0], np.nan)
    i = (np.arange(F.N) + 0.5) * F.STEP - F.N * F.STEP / 2
    near = np.hypot(i[:, None], i[None]) <= 8
    top = lambda k: float(np.sort(np.nan_to_num(z(k)[near], nan=-15))[-5:].mean())
    v = z(1)[near]
    return dict(low=top(2), second=top(3), echo=float((s[0] > 0).mean()), rain=float(np.nanpercentile(z(0), 95)) if (s[0] > 0).any() else np.nan, spread=float(np.nanpercentile(v, 95) - np.nanpercentile(v, 5)) if np.isfinite(v).sum() > 20 else np.nan, voids=float((s[1][near] == 0).mean()))


def pair(a):
    try:
        key, az, r0, east, north, key2, az2, r2, late = a
        one, two = F.Volume(F.L.fetch(key), az, r0, F.highest(r0, r2)), F.Volume(F.L.fetch(key2), az2, r2)
        if len(one.tilts) < 3 or len(two.tilts) < 2:
            return None
        g = np.random.default_rng(int(r0 * 1000))
        a = F.square([one.own(0), one.own(1)], az, r0, east, north)
        made = F.square([one.view(k, r2, east, north, g) for k in (0, 1)], az, r2, east, north)
        real = F.square([two.own(0), two.own(1)], az2, r2, east, north)
        return dict(r0=r0, r2=r2, near=measure(a), made=measure(made), real=measure(real))
    except Exception as e:
        return dict(why=repr(e)[:100])


def pairs(folder, n):
    m = pd.read_parquet(f"{folder}/moments.parquet")
    assert m.day.max() < "2023"
    aim = {(c[0], c[1]): (j["key"], j["start"], c) for j in json.load(open(f"{folder}/jobs.json")) for c in j["cells"]}
    files, out, seen = scan.Files(), [], set()
    import datetime as dt

    for i in np.random.default_rng(1).permutation(len(m)):
        x = m.iloc[i]
        if x.scan0 < 0 or (x.day, x.storm) in seen or not 30 <= x.km <= 75:
            continue
        key, start, c = aim[i, 0]
        s0 = scan.SITES.index(x.site)
        a = np.radians(c[2])
        la = scan.SLAT[s0] + c[3] / 1000 * np.cos(a) / 111.195
        lo = scan.SLON[s0] + c[3] / 1000 * np.sin(a) / (111.195 * np.cos(np.radians(la)))
        d = scan.km(scan.SLAT, scan.SLON, la, lo)
        for s in np.flatnonzero((d > 95) & (d < 145)):
            v = files.volumes(scan.SITES[s], dt.datetime.fromtimestamp(start, dt.timezone.utc).date())
            k = [q for q in v if abs(q - start) <= 120]
            if k:
                q = min(k, key=lambda q: abs(q - start))
                late = (q - start) / 1000
                az, r = scan.bearing(scan.SLAT[s], scan.SLON[s], la + x.north * late / 111.195, lo + x.east * late / (111.195 * np.cos(np.radians(la))))
                out.append((key, c[2], c[3] / 1000, x.east, x.north, v[q], float(az), float(r), late))
                seen.add((x.day, x.storm))
                break
        if len(out) == n:
            break
    return out


if __name__ == "__main__":
    folder, out, *n = sys.argv[1:]
    todo = pairs(folder, int(n[0]) if n else 60)
    with Pool(int(n[1]) if len(n) > 1 else 4) as p:
        r = [q for q in p.imap_unordered(pair, todo) if q]
    bad, r = [q for q in r if "why" in q], [q for q in r if "why" not in q]
    json.dump(r, open(out, "w"))
    print(len(todo), "pairs,", len(r), "read,", len(bad), "failed", bad[:2])
    for k in ("low", "second", "echo", "rain", "spread", "voids"):
        a, b, c = (np.array([q[w][k] for q in r]) for w in ("near", "made", "real"))
        ok = np.isfinite(a) & np.isfinite(b) & np.isfinite(c)
        a, b, c = a[ok], b[ok], c[ok]
        print(f"{k:7s} middle: near {np.median(a):6.2f}  made far {np.median(b):6.2f}  really far {np.median(c):6.2f};  made - real {np.median(b - c):+.2f} (half within {np.percentile(b - c, 25):+.2f} to {np.percentile(b - c, 75):+.2f}), near - real {np.median(a - c):+.2f};  together (rank) made {pd.Series(b).corr(pd.Series(c), 'spearman'):.2f}, near {pd.Series(a).corr(pd.Series(c), 'spearman'):.2f}")
