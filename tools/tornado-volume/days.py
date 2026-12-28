"""
The three numbers that passed the gate (depth, mid, column), once for each volume of the nearest radar, for every storm with a chance of
0.03 or more. No outcome is read here.

  python days.py <newer-days.parquet> <days.txt> <out folder> [processes]      one <day>.parquet each; days that are there are skipped

A value counts from `m`: the end of the last ray used, 15 seconds and 30 more; never before the storm itself was known.
"""
import datetime as dt
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

import whole as W

L, K = W.L, W.K
# Tilts that every storm pattern (12, 112, 212, 215) has; each only once, the volume's first.
FIXED = (0.5, 0.9, 1.3, 1.8, 2.4, 3.1, 4.0, 5.1, 6.4, 8.0, 10.0)
LEAST, HOLD, PIECE = 0.03, 600, 12  # PIECE: volumes read in one go
_unpack, _kept = L._unpack, {}


def unpack(buf, at):
    """Storms of the same volume share what is unpacked."""
    k = at[0]
    if k not in _kept:
        _kept[k] = _unpack(buf, at)
    return _kept[k]


L._unpack = unpack


def table(src, days):
    d = pd.read_parquet(src, columns=["day", "storm", "known", "lat", "lon", "east", "north", "second"])
    d["day"] = d.day.astype(str)
    d = d[d.day.isin(days) & (d["second"] >= LEAST)].copy()
    la, lo = d.lat.to_numpy(float)[:, None], d.lon.to_numpy(float)[:, None]
    names, at = np.array(list(W.RADARS)), np.array(list(W.RADARS.values()))
    k = 111.195 * np.hypot(la - at[:, 0], (lo - at[:, 1]) * np.cos(np.radians(la)))
    d["site"], d["t"] = names[k.argmin(1)], d.known.astype("datetime64[ms, UTC]").astype("int64") / 1000
    return d[k.min(1) <= 150].sort_values(["day", "site", "t"], kind="stable")


def measure(buf, r, start, zero):
    """One storm (its row r) in one volume."""
    x, y = W.xy(r.site, r.lat, r.lon)
    u, v = r.east / 1000, r.north / 1000
    s = np.hypot(u, v)
    e, n = (u / s, v / s) if s > 0.001 else (0, 0)
    x, y = x + W.RIGHT * n - W.BEHIND * e, y - W.RIGHT * e - W.BEHIND * n
    at = lambda q: (x + u * (q - r.t), y + v * (q - r.t))
    px, py = at(start + 150)
    half = np.degrees(np.arcsin(min(0.99, K.HALF_KM / max(np.hypot(px, py), K.HALF_KM * 1.02))))
    cuts = L.volume(buf, np.degrees(np.arctan2(px, py)) % 360, half + 5, top=20)
    if not cuts:
        return None
    m = max(c["end"] for c in cuts) + W.CALC_S
    if m - start > 900:
        return None
    one = three(W.newest(cuts, "VEL", m), W.newest(cuts, "ZDR", m), at, zero)
    vel, zdr = fixed(cuts, "VEL"), fixed(cuts, "ZDR")
    two = three(vel, zdr, at, zero)
    return dict(m=m, m_f=max((c["end"] for c in (*vel, *zdr)), default=m) + W.CALC_S, **one, **{k + "_f": v for k, v in two.items()})


def three(vel, zdr, at, zero):
    rot = W.turning(vel, at)
    mid = [q["vrot"] for q in W.heights(rot, 3, 6)]
    return dict(depth=W.depth(rot) if len(rot) >= 3 else np.nan, mid=float(np.mean(mid)) if mid else np.nan, column=W.column(zdr, at, zero))


def fixed(cuts, field):
    out = []
    for e in FIXED:
        c = [c for c in cuts if field in c and abs(c["el"] - e) <= 0.19]
        if c:
            out.append(min(c, key=lambda c: c["end"]))
    return out


def site(a):
    """One radar on one day."""
    name, s, d, part = a
    t0, t1 = d.t.min(), d.t.max()
    vs = {}
    for q in {dt.datetime.fromtimestamp(z, W.UTC).date() for z in (t0 - 1500, t1)}:
        vs |= W.radar.volumes("K" + s if len(s) == 3 else s, q)
    todo, storms = [], {k: g for k, g in d.groupby("storm")}
    for k in sorted(vs):
        near = [n for n, g in storms.items() if ((g.t >= k + 180) & (g.t <= k + 420 + HOLD)).any()]
        if near:
            todo.append((k, near))
    todo = todo[part * PIECE : (part + 1) * PIECE]
    out, size, bad = [], 0, 0
    with ThreadPoolExecutor(2) as ex:
        ahead = [ex.submit(L.fetch, vs[k]) for k, _ in todo[:2]]
        for i, (k, near) in enumerate(todo):
            buf = ahead[i].result()
            ahead[i] = None
            if i + 2 < len(todo):
                ahead.append(ex.submit(L.fetch, vs[todo[i + 2][0]]))
            _kept.clear()
            if buf is None:
                continue
            size += len(buf)
            high = W.altitude(buf)
            for n in near:
                g = storms[n]
                before = g[g.t <= k + 240]
                r = before.iloc[-1] if len(before) else g.iloc[0]
                try:
                    o = measure(buf, r, k, r.zero - high)
                except Exception as e:
                    bad += 1
                    print("broken:", name, s, k, n, type(e).__name__, e, flush=True)
                    continue
                if o:
                    out.append(dict(day=name, storm=n, site=s, start=k, counts=max(o["m"], r.t), counts_f=max(o["m_f"], r.t)) | o)
    return name, out, size, bad


def hour(a):
    h, g = a
    for n in range(3):
        try:
            return g.assign(zero=W.freezing(int(h) * 3600, list(zip(g.lat, g.lon))))
        except Exception as e:
            print("melting level:", int(h), type(e).__name__, e, flush=True)
            time.sleep(3)
    return g.assign(zero=np.nan)


if __name__ == "__main__":
    src, listed, folder, *n = sys.argv[1:]
    os.makedirs(folder, exist_ok=True)
    d = table(src, {x for x in open(listed).read().split() if not os.path.exists(f"{folder}/{x}.parquet")})
    begin = time.time()
    print(d.day.nunique(), "days,", len(d), "rows", flush=True)
    with ThreadPoolExecutor(6) as ex:
        d = pd.concat(ex.map(hour, d.groupby(d.t // 3600))).sort_values(["day", "site", "t"], kind="stable")
    print("melting levels:", round(100 * d.zero.notna().mean(), 1), "of 100 rows,", round(time.time() - begin), "s", flush=True)
    jobs = []
    for (name, s), g in d.groupby(["day", "site"], sort=False):
        # More pieces than there can be volumes (one in 150 s at most); empty ones cost nothing.
        jobs += [(name, s, g, k) for k in range(int((g.t.max() - g.t.min() + 1100) / 150 / PIECE) + 1)]
    left, got = pd.Series([j[0] for j in jobs]).value_counts().to_dict(), {}
    done = size = bad = values = 0
    with Pool(int(n[0]) if n else 4) as p:
        for name, out, b, w in p.imap_unordered(site, jobs):
            got.setdefault(name, []).extend(out)
            size, bad, values, left[name] = size + b, bad + w, values + len(out), left[name] - 1
            if not left[name]:
                o = pd.DataFrame(got.pop(name), columns=["day", "storm", "site", "start", "counts", "counts_f", "m", "m_f", "depth", "mid", "column", "depth_f", "mid_f", "column_f"])
                o.to_parquet(f"{folder}/{name}.part")
                os.rename(f"{folder}/{name}.part", f"{folder}/{name}.parquet")
                done += 1
                print(done, "/", d.day.nunique(), name, len(o), "values; so far", values, "values,", round(size / 1e9), "GB, broken", bad, round(time.time() - begin), "s", flush=True)
