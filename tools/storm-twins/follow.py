"""
Follows a storm's rotation back from a moment, volume by volume, and writes down what each volume shows.

  python follow.py <jobs.parquet> <out folder> <minutes back> [processes]      a job: name, radar, t, lat, lon, u, v, freezing
"""
import datetime as dt
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Process

import numpy as np
import pandas as pd

import level2 as L
import look as K
import radar
from storms import RADARS

UTC = dt.timezone.utc
FIRST_KM, NEXT_KM, TILT_KM = 7, 4, 5
GRID = np.arange(-20, 20.01, 0.5)


def xy(site, lat, lon):
    la, lo = RADARS[site]
    b, d = np.radians(lat), np.radians(lon - lo)
    a = np.radians(la)
    az = np.arctan2(np.sin(d) * np.cos(b), np.cos(a) * np.sin(b) - np.sin(a) * np.cos(b) * np.cos(d))
    from truth import km

    r = float(km(la, lo, lat, lon))
    return r * np.sin(az), r * np.cos(az)


_lists = {}


def volumes(site, d):
    if (site, d) not in _lists:
        _lists[(site, d)] = radar.volumes("K" + site, d)
    return _lists[(site, d)]


def grid(q, f, x0, y0):
    """A field on 0.5 km squares around the place, north up (nearest gate)."""
    X, Y = np.meshgrid(x0 + GRID, y0 + GRID)
    r, a = np.hypot(X, Y), np.arctan2(X, Y)
    i = np.rint(((a - q.az[0] + np.pi) % (2 * np.pi) - np.pi) / np.median(np.diff(q.az))).astype(int)
    j = np.rint((r - q.r[0]) / (q.r[1] - q.r[0])).astype(int)
    ok = (i >= 0) & (i < f.shape[0]) & (j >= 0) & (j < f.shape[1])
    return np.where(ok, f[np.clip(i, 0, f.shape[0] - 1), np.clip(j, 0, f.shape[1] - 1)], np.nan).astype(np.float16)


def one_volume(buf, x, y, u, v, t, freezing, reach, keep):
    """x, y: expected place at time t. u, v: motion in km/s."""
    d = np.hypot(x, y)
    half = np.degrees(np.arcsin(min(0.99, K.HALF_KM / max(d, K.HALF_KM * 1.02))))
    cuts = L.volume(buf, np.degrees(np.arctan2(x, y)) % 360, half, top=20)
    if not cuts:
        return None, None, None
    move = lambda q: (x + u * (q - t), y + v * (q - t))
    low = [c for c in cuts if "VEL" in c and c["el"] < 0.75]
    out, g = dict(low=[], tilts=[], columns=[]), None
    got = None
    for c in low:
        r = K.rotation(c, *move(c["t"]), reach)
        if r:
            out["low"].append(r[0])
            if got is None:
                got = r
    if got is None:
        return out, None, None
    a = got[0]
    after = lambda q: (a["x"] + u * (q - a["t"]), a["y"] + v * (q - a["t"]))
    seen = set()
    for c in cuts:
        if "VEL" not in c or c["el"] < 0.75 or round(c["el"], 1) in seen or L.height(np.hypot(a["x"], a["y"]), c["el"]) > 9:
            continue
        seen.add(round(c["el"], 1))
        r = K.rotation(c, *after(c["t"]), TILT_KM)
        if r:
            e = r[0]
            px, py = after(c["t"])
            e["dx"], e["dy"] = e["x"] - px, e["y"] - py  # from the lowest rotation, moved along to this cut's time
            out["tilts"].append(e)
    if np.isfinite(freezing):
        for c in cuts:
            if "ZDR" in c and "VEL" in c:
                w = K.column(c, *after(c["t"]), freezing)
                if w:
                    out["columns"].append([round(w[0], 2), round(w[1], 2)])
    s = next((c for c in cuts if "ZDR" in c and c["el"] < 0.75), None)
    if s is not None:
        px, py = after(s["t"])
        r = K.rain(s, px, py)
        if r is not None:
            out["rain"] = K.arc_and_foot(r, px, py, u, v)
            if keep:
                q, ref, zdr, kdp, _ = r
                g = dict(ref=grid(q, ref, px, py), zdr=grid(q, zdr, px, py), kdp=grid(q, kdp, px, py))
    if keep and g is not None:
        q, vel, sh = got[1]
        g |= dict(vel=grid(q, vel, a["x"], a["y"]), shear=grid(q, sh * 1000, a["x"], a["y"]), place=np.array([a["x"], a["y"], u, v]))
    return out, a, g


def follow(j, back, keep, ex):
    t0 = j["t"]
    d = {dt.datetime.fromtimestamp(t0 - back * 60 - 600, UTC).date(), dt.datetime.fromtimestamp(t0, UTC).date()}
    vs = {}
    for q in d:
        vs |= volumes(j["radar"], q)
    # The list's time is the volume's minute: the newest volume begun at most a minute after it, and those before.
    ks = sorted((k for k in vs if t0 - back * 60 - 300 <= k <= t0 + 75), reverse=True)
    if not ks or t0 - ks[0] > 480:
        return []
    x, y = xy(j["radar"], j["lat"], j["lon"])
    u, v = j["u"] / 1000, j["v"] / 1000
    t, reach, rows, lost = t0, FIRST_KM, [], 0
    todo = [ex.submit(L.fetch, vs[k]) for k in ks[:3]]
    for n, k in enumerate(ks):
        buf = todo[n].result()
        todo[n] = None
        if n + 3 < len(ks):
            todo.append(ex.submit(L.fetch, vs[ks[n + 3]]))
        if buf is None:
            continue
        px, py = x + u * (k + 30 - t), y + v * (k + 30 - t)
        lead = (k - t0) / 60
        want = keep and min(abs(lead + m) for m in (0, 15, 30, 45)) <= 3.5
        out, a, g = one_volume(buf, px, py, u, v, k + 30, j["freezing"], reach, want)
        row = dict(name=j["name"], k=k, lead=round(lead, 2), found=a is not None)
        if out:
            row |= out
        rows.append(row)
        if g is not None and want:
            np.savez_compressed(f"{keep}/{j['name']}_{int(round(-lead)):02d}.npz", **g)
        if a is None:
            lost += 1
            if lost > 3:
                break
            continue
        lost = 0
        # The track can't run away from the storm list's own way: at most 12 km from it.
        cx, cy = xy(j["radar"], j["lat"], j["lon"])
        cx, cy = cx + u * (a["t"] - t0), cy + v * (a["t"] - t0)
        if np.hypot(a["x"] - cx, a["y"] - cy) <= 12:
            x, y, t = a["x"], a["y"], a["t"]
        reach = NEXT_KM
    return rows


def work(js, out, back, keep):
    with ThreadPoolExecutor(3) as ex:
        for j in js:
            o = f"{out}/{j['name']}.json"
            if os.path.exists(o):
                continue
            try:
                r = follow(j, back, keep, ex)
            except Exception as e:  # one broken storm mustn't stop the rest
                r = [dict(name=j["name"], why=f"{type(e).__name__}: {e}"[:200])]
            with open(o + ".part", "w") as f:
                json.dump(r, f, default=lambda z: None if z != z else float(z))
            os.rename(o + ".part", o)


if __name__ == "__main__":
    src, out, back = sys.argv[1], sys.argv[2], int(sys.argv[3])
    n = int(sys.argv[4]) if len(sys.argv) > 4 else 4
    keep = f"{out}/grids" if back >= 45 else None
    os.makedirs(keep or out, exist_ok=True)
    js = pd.read_parquet(src).sort_values(["radar", "t"]).to_dict("records")
    ps = [Process(target=work, args=(js[i::n], out, back, keep)) for i in range(n)]
    [p.start() for p in ps]
    [p.join() for p in ps]
