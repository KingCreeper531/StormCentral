"""
Rotations near each listed storm, in the scans it was seen in (MARK-PLACE.md). No outcome is read.

  python place_read.py rows <older-days.parquet> <days.txt> <score column> <lowest score> <folder>     rows.parquet, jobs.json
  python place_read.py read <folder> <decode.cjs> [processes]                                          <n>.jsonl

rows: storms at or above the lowest score, and listed storms within 25 km of them at that time (`other`). A storm is looked at in every
scan of its nearest radar that began in the 30 minutes before one of its rows and could be there by then.
"""
import datetime as dt
import glob
import json
import os
import sys
import types
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Process

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [f"{HERE}/../tornado-look/v2", f"{HERE}/../tornado-look"]
KM, REACH, BACK_S, SPAN_S = 111.195, 15.0, 1800, 600


def at_tornado(d, behind=5.0, right=3.7):
    v = np.hypot(d.east, d.north)
    e, n = (np.where(v > 1, x / np.maximum(v, 1e-6), 0) for x in (d.east, d.north))
    return d.assign(elat=d.lat - (behind * n + right * e) / KM, elon=d.lon + (right * n - behind * e) / (KM * np.cos(np.radians(d.lat))))


def rows(table, listed, score, low, folder):
    import pandas as pd

    sys.modules.setdefault("train", types.ModuleType("train"))
    import scan
    from compare import nearest

    days = open(listed).read().split()
    d = pd.read_parquet(table, columns=["day", "storm", "known", "lat", "lon", "east", "north", score], filters=[("day", "in", days)])
    d = d.assign(day=d.day.astype(str), t=d.known.astype("datetime64[s, UTC]").astype("int64"), score=d[score].astype(float)).drop(columns=["known"] + [score] * (score != "score"))
    for c in ("lat", "lon", "east", "north"):
        d[c] = d[c].astype(float)
    d = at_tornado(d).sort_values(["day", "storm", "t"], kind="stable").reset_index(drop=True)
    d["other"] = False
    keep = (d.score >= low).to_numpy()
    side = np.zeros(len(d), bool)
    for _, g in d.groupby("day"):
        i = g.index.to_numpy()
        t, la, lo, st = (g[c].to_numpy() for c in ("t", "elat", "elon", "storm"))
        order = np.argsort(t, kind="stable")
        ts = t[order]
        for k in np.flatnonzero(keep[i]):
            j = order[np.searchsorted(ts, t[k] - 240) : np.searchsorted(ts, t[k], side="right")]
            near = np.hypot((la[j] - la[k]) * KM, (lo[j] - lo[k]) * KM * np.cos(np.radians(la[k]))) <= 25
            side[i[j[near & (st[j] != st[k])]]] = True
    d["other"] = side & ~keep
    d = d[keep | side].reset_index(drop=True)
    far = scan.km(scan.SLAT[None], scan.SLON[None], d.elat.to_numpy()[:, None], d.elon.to_numpy()[:, None])
    d["site"], d["km"] = far.argmin(1), far.min(1)
    q = d[d.km <= 150]
    fs, utc = scan.Files(), dt.timezone.utc
    # Every ten minutes of a storm at one radar asks for the scans of the half hour before.
    need = {}
    for x in q.itertuples():
        need.setdefault((x.site, x.day, x.storm), []).append(x)
    pairs = sorted({(s, dt.datetime.fromtimestamp(x.t - o, utc).date()) for (s, _, _), xs in need.items() for x in (xs[0], xs[-1]) for o in (0, BACK_S)})

    def load(k):
        v = fs.volumes(scan.SITES[k[0]], k[1])
        return k, (v, [fs.level3(scan.SITES[k[0]], c, k[1], len(v)) for c in scan.VELOCITY])

    with ThreadPoolExecutor(24) as ex:
        lists = dict(ex.map(load, pairs))
    jobs = {}
    for (s, day, storm), xs in need.items():
        v, l3 = {}, [{}, {}]
        for o in {dt.datetime.fromtimestamp(x.t - o, utc).date() for x in (xs[0], xs[-1]) for o in (0, BACK_S)}:
            if (s, o) in lists:
                v = {**v, **lists[s, o][0]}
                l3 = [{**a, **b} for a, b in zip(l3, lists[s, o][1])]
        t = np.array([x.t for x in xs])
        for k in sorted(v):
            i = np.searchsorted(t, k + 60)
            if i == len(t) or t[i] - k > BACK_S:
                continue  # no row of the storm in the half hour after the scan
            guide = [nearest(f, k) for f in l3]
            if not all(guide):
                continue
            x = xs[i]
            back = (x.t - 40 - k) / 1000
            la, lo = x.elat - x.north * back / KM, x.elon - x.east * back / (KM * np.cos(np.radians(x.elat)))
            az, r = scan.bearing(scan.SLAT[s], scan.SLON[s], la, lo)
            j = jobs.setdefault(v[k], {"key": v[k], "start": int(k), "vel": [f[0] for f in guide], "up": max([float(k)] + [f[1] for f in guide]), "cells": []})
            j["cells"].append([day, int(storm), round(float(az), 2), int(r * 1000), round(float(la), 4), round(float(lo), 4)])
    os.makedirs(folder, exist_ok=True)
    d.assign(site=[scan.SITES[i] for i in d.site]).to_parquet(f"{folder}/rows.parquet")
    js = sorted(jobs.values(), key=lambda j: j["key"])
    json.dump(js, open(f"{folder}/jobs.json", "w"))
    print(len(days), "days;", int((~d.other).sum()), "rows,", int(d.other.sum()), "of neighbors;", len(js), "scans,", sum(len(j["cells"]) for j in js), "looks")


def rotations(x, az0, range_m, most=5):
    """The strongest rotations within 15 km of the middle: km east and north of it, shear (1/s x 1000), vrot, shear and vrot at the second tilt."""
    from scipy.ndimage import maximum_filter
    from turn import slope, three

    km = np.maximum((range_m - 30000) / 1000 + (np.arange(240) + 0.5) * 0.25, 0.5)
    az = np.radians(az0 - 30 + (np.arange(120) + 0.5) * 0.5)
    e, n = np.sin(az)[:, None] * km - np.sin(np.radians(az0)) * range_m / 1000, np.cos(az)[:, None] * km - np.cos(np.radians(az0)) * range_m / 1000
    v = [three(np.where(np.nan_to_num(x[t], nan=-99) >= 15, x[2 + t], np.nan)) for t in (0, 1)]
    s = [np.where(km >= 5, np.nan_to_num(slope(a, km), nan=0) * 1000, 0) for a in v]
    z = np.where(np.hypot(e, n) <= REACH, s[0], 0)
    top = (z >= 3) & (z == maximum_filter(z, (5, 9)))
    got = []

    def speed(a, i, j):
        w = min(max(int(round(3 / (km[j] * np.radians(0.5)))), 1), 40)
        g = slice(max(j - 6, 0), j + 7)
        up, down = a[i : i + w + 1, g], a[max(i - w, 0) : i + 1, g]
        return float((np.nanmax(up) - np.nanmin(down)) / 2) if np.isfinite(up).any() and np.isfinite(down).any() else 0.0

    for i, j in sorted(zip(*np.nonzero(top)), key=lambda p: -z[p]):
        if any(np.hypot(e[i, j] - g[0], n[i, j] - g[1]) < 4 for g in got):
            continue
        # The middle: weighted by shear above half of the highest, within 2 km.
        w = np.where((np.hypot(e - e[i, j], n - n[i, j]) <= 2) & (s[0] >= z[i, j] / 2), s[0], 0)
        near = np.where(np.hypot(e - e[i, j], n - n[i, j]) <= 3, s[1], 0)
        a, b = np.unravel_index(near.argmax(), near.shape)
        got.append([round(float((w * e).sum() / w.sum()), 2), round(float((w * n).sum() / w.sum()), 2), round(float(z[i, j]), 2), round(speed(v[0], i, j), 1), round(float(near[a, b]), 2), round(speed(v[1], a, b), 1) if near[a, b] > 0 else 0.0])
        if len(got) == most:
            break
    return got


def work(js, out, decoder, ahead=10):
    import radar
    import scan

    dec = radar.Decoder(decoder)
    with ThreadPoolExecutor(ahead) as ex, open(out, "a") as f:
        it, waiting = iter(js), []

        def more():
            while len(waiting) < ahead and (j := next(it, None)):
                waiting.append((j, ex.submit(radar.fetch, j["key"], [None, None], j["vel"])))

        more()
        while waiting:
            j, fut = waiting.pop(0)
            more()
            row = {"key": j["key"], "start": j["start"], "up": j["up"]}
            try:
                buf, kdp, vel = fut.result()
                if buf is None:
                    raise ValueError("no file")
                info, data, row["end"] = scan.decode(dec, j["key"], buf, kdp, [(c[2], c[3]) for c in j["cells"]], vel)
                if data is None or not all(info.get("guided") or [0]):
                    raise ValueError(info.get("why") or "no velocity guide")
                row["looks"] = [[c[0], c[1], c[4], c[5], round(c[3] / 1000, 1), rotations(x, c[2], c[3])] for c, x in zip(j["cells"], data)]
            except Exception as e:  # one broken file mustn't stop the rest
                row["why"] = f"{type(e).__name__}: {e}"[:120]
                if dec.p.poll() is not None:
                    dec = radar.Decoder(decoder)
            f.write(json.dumps(row) + "\n")
            f.flush()
    dec.close()


if __name__ == "__main__":
    what, *a = sys.argv[1:]
    if what == "rows":
        rows(a[0], a[1], a[2], float(a[3]), a[4])
    else:
        sys.modules.setdefault("train", types.ModuleType("train"))
        folder, decoder, *n = a
        n = int(n[0]) if n else 4
        js = json.load(open(f"{folder}/jobs.json"))
        done = {json.loads(l)["key"] for f in glob.glob(f"{folder}/*.jsonl") for l in open(f) if l.endswith("\n")}
        js = [j for j in js if j["key"] not in done]
        ps = [Process(target=work, args=(js[i::n], f"{folder}/{i}.jsonl", decoder)) for i in range(n)]
        [p.start() for p in ps]
        [p.join() for p in ps]
        print("read", len(js))
