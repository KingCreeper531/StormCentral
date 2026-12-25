"""
The updraft's ZDR column alone (try 2), from only the end of each Level 2 file: the low scans, more than half of it, stay where they are.

  python column.py <newer-days.parquet> <days.txt> <out folder> [processes]      one <day>.parquet each; days that are there are skipped

The value is days.py's `column_f`: only tilts that every storm pattern has, each the volume's first. It counts from the end of the last
ray of the tilt it uses, 15 seconds and 30 more; never before the storm itself was known. No outcome is read here.
"""
import datetime as dt
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

import days as D

W, L = D.W, D.L
MAGIC = re.compile(rb"BZh\d1AY&SY")
# Where a tilt begins in the file at the earliest, as a share of its bytes. Too late only costs another request.
BEGINS = {0.5: 0, 0.9: 0, 1.3: 0.33, 1.8: 0.45, 2.4: 0.62, 3.1: 0.7, 4.0: 0.77, 5.1: 0.82, 6.4: 0.86, 8.0: 0.9, 10.0: 0.93}


def fetch(key, a, b):
    r = W.radar.get(f"{W.radar.L2}/{key}", {"Range": f"bytes={a}-{b - 1}"})
    return b"" if r is None else r.content


def place(r):
    x, y = W.xy(r.site, r.lat, r.lon)
    u, v = r.east / 1000, r.north / 1000
    s = np.hypot(u, v)
    e, n = (u / s, v / s) if s > 0.001 else (0, 0)
    x, y = x + W.RIGHT * n - W.BEHIND * e, y - W.RIGHT * e - W.BEHIND * n
    return lambda q: (x + u * (q - r.t), y + v * (q - r.t))


def start(rows, k, high):
    """Share of the file from which the tilt just under 1 km above the melting level is there for all storms."""
    out = []
    for r in rows:
        far = np.hypot(*place(r)(k + 150))
        under = [e for e in D.FIXED if L.height(far, e) <= r.zero - high + 0.9]
        out.append(BEGINS[max(under)] if under else 0)
    return min(out)


def measure(buf, r, k, zero, whole):
    """(value or None, was enough of the file there?)"""
    at = place(r)
    px, py = at(k + 150)
    half = np.degrees(np.arcsin(min(0.99, D.K.HALF_KM / max(np.hypot(px, py), D.K.HALF_KM * 1.02))))
    cuts = L.volume(buf, np.degrees(np.arctan2(px, py)) % 360, half + 5, want=("REF", "ZDR", "RHO"), top=20)
    if not whole:
        cuts = cuts[1:]  # the first may have begun before
    zdr = D.fixed(cuts, "ZDR")
    h = lambda c: L.height(np.hypot(*at(c["t"])), c["el"]) - zero - 1
    # Enough: the tilts just under and just over the height, neighbours in the list, so that no better one lies in the part left out.
    # (An extra low scan in the middle of the file is under it too, but not a neighbour.)
    seen = {int(np.argmin([abs(c["el"] - e) for e in D.FIXED])): h(c) for c in zdr}
    if not whole and not any(v <= 0 < seen.get(i + 1, -1) for i, v in seen.items()):
        return None, False
    fit = [c for c in zdr if -0.7 <= h(c) <= 1]
    if not fit:
        return None, True
    c = min(fit, key=lambda c: abs(h(c)))
    m = c["end"] + W.CALC_S
    return (dict(m=m, column=W.column([c], at, zero)) if m - k <= 900 else None), True


def site(a):
    """One radar on one day."""
    name, s, d, part = a
    t0, t1, vs = d.t.min(), d.t.max(), {}
    for q in {dt.datetime.fromtimestamp(z, W.UTC).date() for z in (t0 - 1500, t1)}:
        for key, _, size in W.radar.listing(W.radar.L2, f"{q:%Y/%m/%d}/K{s}/"):
            m = re.search(r"(\d{8}_\d{6})_V06$", key)
            if m:
                vs[dt.datetime.strptime(m[1], "%Y%m%d_%H%M%S").replace(tzinfo=W.UTC).timestamp()] = key, size
    todo, storms = [], {k: g for k, g in d.groupby("storm")}
    for k in sorted(vs):
        near = [n for n, g in storms.items() if ((g.t >= k + 60) & (g.t <= k + 420 + D.HOLD)).any()]
        if near:
            todo.append((k, near))
    out, load, all_, again, bad = [], 0, 0, 0, 0
    for k, near in todo[part * D.PIECE : (part + 1) * D.PIECE]:
        key, size = vs[k]
        rows = []
        for n in near:
            g = storms[n]
            before = g[g.t <= k + 240]
            r = before.iloc[-1] if len(before) else g.iloc[0]
            if np.isfinite(r.zero):
                rows.append(r)
        if not rows or size < 100_000:
            continue
        a = int(size * start(rows, k, d.high.iloc[0]))
        raw, all_ = fetch(key, a, size), all_ + size
        load += len(raw)
        while rows:
            D._kept.clear()
            first = MAGIC.search(raw) if a else None
            buf = raw if not a else bytes(24) + raw[first.start() - 4 :] if first and first.start() >= 4 else b""
            high = W.altitude(buf) if buf else np.nan
            missing = []
            for r in rows:
                try:
                    o, enough = measure(buf, r, k, r.zero - high, not a) if buf else (None, not a)
                except Exception as e:
                    bad += 1
                    print("broken:", name, s, k, r.storm, type(e).__name__, e, flush=True)
                    continue
                if not enough:
                    missing.append(r)
                elif o and np.isfinite(o["column"]):
                    out.append(dict(day=name, storm=r.storm, site=s, start=k, counts=max(o["m"], r.t)) | o)
            rows = missing
            if rows:
                b = int(a - 0.1 * size) if a > 0.3 * size else 0
                raw, load, a, again = fetch(key, b, a) + raw, load + a - b, b, again + 1
    return name, out, load, all_, again, bad


if __name__ == "__main__":
    src, listed, folder, *n = sys.argv[1:]
    os.makedirs(folder, exist_ok=True)
    d = D.table(src, {x for x in open(listed).read().split() if not os.path.exists(f"{folder}/{x}.parquet")})
    begin = time.time()
    print(d.day.nunique(), "days,", len(d), "rows", flush=True)
    with ThreadPoolExecutor(6) as ex:
        d = pd.concat(ex.map(D.hour, d.groupby(d.t // 3600))).sort_values(["day", "site", "t"], kind="stable")
    d["high"] = 0.3  # only to guess where to begin; the file's own height is used for the value
    print("melting levels:", round(100 * d.zero.notna().mean(), 1), "of 100 rows,", round(time.time() - begin), "s", flush=True)
    jobs = []
    for (name, s), g in d.groupby(["day", "site"], sort=False):
        jobs += [(name, s, g, k) for k in range(int((g.t.max() - g.t.min() + 1100) / 150 / D.PIECE) + 1)]
    left, got = pd.Series([j[0] for j in jobs]).value_counts().to_dict(), {}
    done = load = all_ = again = bad = values = 0
    with Pool(int(n[0]) if n else 4) as p:
        for name, out, b, f, z, w in p.imap_unordered(site, jobs):
            got.setdefault(name, []).extend(out)
            load, all_, again, bad, values, left[name] = load + b, all_ + f, again + z, bad + w, values + len(out), left[name] - 1
            if not left[name]:
                o = pd.DataFrame(got.pop(name), columns=["day", "storm", "site", "start", "counts", "m", "column"])
                o.to_parquet(f"{folder}/{name}.part")
                os.rename(f"{folder}/{name}.part", f"{folder}/{name}.parquet")
                done += 1
                print(done, "/", d.day.nunique(), name, len(o), "values; so far", values, "values,", round(load / 1e9, 1), "of", round(all_ / 1e9, 1), "GB, further requests", again, "broken", bad, round(time.time() - begin), "s", flush=True)
