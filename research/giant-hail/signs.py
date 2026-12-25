"""
One number per storm and sign, from the radar volumes 42 to 10 minutes before T (PLAN.md).

  python signs.py open|closed [processes]      → HAIL_WORK/signs-open.parquet. Prints nothing about giant or small.
"""
import json
import os
import pickle
import sys
import warnings
import zlib
from multiprocessing import Pool

import numpy as np
import pandas as pd

import level2 as L
import look as K
from fetch import jobs, place
from where import HERE, WORK, check

warnings.filterwarnings("ignore", category=RuntimeWarning)
NEAR = 10  # km around the storm's cell


def smooth(a):
    """Median of 3 by 3 gates where at least 5 are there."""
    s = np.stack([np.roll(np.roll(a, i, 0), j, 1) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    return np.where(np.isfinite(s).sum(0) >= 5, np.nanmedian(s, 0), np.nan)


def cell(q):
    return q.r * (q.r[1] - q.r[0]) * np.median(np.abs(np.diff(q.az))) * np.ones(q.v.shape)


def polar(c, x, y):
    """Reflectivity, ZDR, correlation within NEAR km, and the area of each gate."""
    q = K.Cut(c, "ZDR", x, y)
    if min(q.v.shape) < 5:
        return None
    return dict(near=np.hypot(q.x - x, q.y - y) <= NEAR, ref=q.other("REF"), zdr=smooth(q.v), rho=smooth(q.other("RHO")), area=cell(q))


def spin(c, x, y):
    """Half the speed difference of the strongest rotation within 8 km, either way round, m/s."""
    v = [r[0]["vrot"] for r in (K.rotation(c, x, y, 8), K.rotation(c | {"VEL": -c["VEL"]}, x, y, 8)) if r]
    return np.nanmax(v) if len(v) and np.isfinite(v).any() else np.nan


def spread(c, x, y):
    """Largest rise of the speed along the beam, over 3 to 20 km, within 12 km: the storm-top divergence of one cut, m/s."""
    q = K.Cut(c, "VEL", x, y)
    if min(q.v.shape) < 5:
        return np.nan
    ref = q.other("REF")
    v = L.dealias(np.where(ref >= 0, q.v, np.nan), c["nyq"])
    v = np.where(np.hypot(q.x - x, q.y - y) <= 12, smooth(v), np.nan)
    if np.isfinite(v).sum() < 60 or L.jumps(v, c["nyq"], np.isfinite(v)):
        return np.nan
    dr, best = q.r[1] - q.r[0], np.full(len(v), np.nan)
    for lag in range(int(3 / dr), int(20 / dr), 2):
        if lag < v.shape[1]:
            best = np.fmax(best, np.nanmax(v[:, lag:] - v[:, :-lag], 1))
    b = best[np.isfinite(best)]
    return float(np.sort(b)[-3]) if len(b) >= 5 else np.nan  # the third highest radial: one bad radial decides nothing


def volume(cuts, r, at):
    z0, z10, z20 = r["z0"], r["z10"], r["z20"]
    o = dict(t=np.median([c["t"] for c in cuts]))
    seen, w, low, rot, top, bias = {}, [], [], [], [], []
    for c in cuts:
        x, y = at(c["t"])
        h = float(L.height(np.hypot(x, y), c["el"]))
        if "ZDR" in c and "REF" in c:
            p = polar(c, x, y)
            if p:
                A = lambda m: float((p["area"] * (m & p["near"])).sum())
                if abs(h - z0 - 1) <= 0.8:
                    w.append((abs(h - z0 - 1), h - z0, A((p["zdr"] >= 1) & (p["ref"] >= 25) & (p["rho"] >= 0.8)), A((p["zdr"] >= 1) & (p["ref"] >= 40) & (p["rho"] >= 0.8)), A(p["ref"] >= 40)))
                if z10 <= h <= z20 + 0.8:
                    core = p["ref"] >= 45
                    low.append((A(core & (p["rho"] < 0.93)), A(core), np.nanpercentile(np.where(p["near"] & (p["ref"] >= 35), p["rho"], np.nan), 5)))
                if h > z0 + 1.5:
                    k = (p["ref"] >= 15) & (p["ref"] <= 30) & (p["rho"] >= 0.98)
                    if k.sum() > 40:
                        bias.append(np.nanmedian(p["zdr"][k]))
        if "VEL" in c and "REF" in c:
            if 4 <= h <= 7.5:
                rot.append(spin(c, x, y))
            if h >= max(z20, 8):
                top.append(spread(c, x, y))
    if w:
        a = min(w)
        o |= dict(wide=np.sqrt(a[2]), wide40=np.sqrt(a[3]), wide_h=a[1], core0=np.sqrt(a[4]))
    if low:
        a = np.array(low)
        o |= dict(lowcc=np.sqrt(a[:, 0].mean()), core=np.sqrt(a[:, 1].mean()), mincc=np.nanmedian(a[:, 2]))
    o |= dict(rot=np.nanmean(rot) if rot and np.isfinite(rot).any() else np.nan, std=np.nanmax(top) if top and np.isfinite(top).any() else np.nan, bias=np.nanmedian(bias) if bias else np.nan, tops=len(top))
    return o


def motion(r):
    """The storm's way from 45 to 10 minutes before T against the mean wind: m/s to the right of the shear, and as a size."""
    w = r["way"]
    w = w[(w.lead >= -45) & (w.lead <= -10)].drop_duplicates("t")
    if len(w) < 4 or np.ptp(w.t) < 900 or not np.isfinite(r["mu"]):
        return {}
    u, v = (np.polyfit(w.t, w[k], 1)[0] * 1000 for k in "xy")
    du, dv = u - r["mu"], v - r["mv"]
    return dict(right=(du * r["sv"] - dv * r["su"]) / r["shear"], off=np.hypot(du, dv), speed=np.hypot(u, v))


KEYS = ("wide", "wide40", "core0", "lowcc", "core", "mincc", "rot", "std", "bias", "wide_h", "tops")


def storm(r):
    f, o = f"{WORK}/vol/{r['name']}.pkl", dict(name=r["name"])
    try:
        w = r["way"]
        m = w[(w.lead >= -42) & (w.lead <= -10)].sort_values("t").mesh.to_numpy()
        o["mesh"], o["mesh_1"], o["mesh_2"] = m.mean(), m[0::2].mean(), m[1::2].mean()
        o |= motion(r)
        if not os.path.exists(f) or not np.isfinite(r["z0"]):
            return o | dict(why="no volumes or no HRRR")
        at = place(r)
        V = [volume(v["cuts"], r, at) for v in pickle.loads(zlib.decompress(open(f, "rb").read())) if v.get("cuts")]
        V = [v for v in V if r["t"] - 2520 <= v["t"] <= r["t"] - 600]
        o["volumes"] = len(V)
        for k in KEYS:
            a = np.array([v.get(k, np.nan) for v in V], float)
            ok = np.isfinite(a)
            # A sign needs 3 volumes. The two halves (every other volume) show how large its error is.
            o[k] = np.median(a[ok]) if ok.sum() >= 3 else np.nan
            if k in ("rot", "mincc"):  # the same from 42 to 25 minutes before only
                e = a[ok & np.array([v["t"] <= r["t"] - 1500 for v in V], bool)]
                o[k + "_early"] = np.median(e) if len(e) >= 2 else np.nan
            if k in ("std", "rot", "wide", "mincc"):
                b = a[ok]
                o[k + "_1"], o[k + "_2"] = (np.median(b[0::2]), np.median(b[1::2])) if ok.sum() >= 4 else (np.nan, np.nan)
    except Exception as e:
        return o | dict(why=f"{type(e).__name__}: {e}"[:120])
    return o | dict(why="")


def ready(part):
    js = jobs(f"{WORK}/used-{part}.parquet", part)
    a = pd.read_parquet(f"{WORK}/air-{part}.parquet").set_index("name")
    st = json.load(open(f"{HERE}/radars.json"))
    for r in js:
        q = a.loc[r["name"]].to_dict() if r["name"] in a.index else {}
        for k in ("mu", "mv", "su", "sv", "shear"):
            r[k] = q.get(k, np.nan)
        # Heights above the radar, as the beam's are.
        up = (q.get("hs", np.nan) - st[r["radar"]]["m"]) / 1000
        for k in ("z0", "z10", "z20"):
            r[k] = q.get(k, np.nan) + up
    return js


if __name__ == "__main__":
    part, n = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 4
    check(part)
    js = ready(part)
    with Pool(n) as p:
        o = pd.DataFrame(list(p.imap_unordered(storm, js, chunksize=4)))
    o.to_parquet(f"{WORK}/signs-{part}.parquet")
    print(o.why.value_counts().to_dict())
    print(o[[*KEYS, "mesh", "right", "off"]].describe().T.round(2).to_string())
