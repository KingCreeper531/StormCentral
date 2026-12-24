"""
Step 1c. The lowest rotation at the moment itself, for every storm that could be half of a pair.

  python first_look.py <env folder> <out.parquet> [processes]

For each tornado storm its moment nearest to 30 minutes ahead. For each of these the 20 storms without a tornado that are
nearest by surroundings, beam height, NOAA's shear and rotation rank, inside wide limits. Only the first 6 MB of the volume are read.
"""
import datetime as dt
import glob
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

import follow as F
import level2 as L
import look as K
import radar
from truth import km

# name: (transform, scale in which a difference of 1 is "one step")
STEPS = dict(ps_srh01=(np.asarray, 60), ps_ebshear=(np.asarray, 10), ps_mlcape=(lambda v: np.sqrt(np.maximum(v, 0)), 8), ps_mlcin=(lambda v: np.maximum(v, -200), 40), ps_pwat=(np.asarray, 0.25), beam=(np.asarray, 0.12), rank30=(np.asarray, 1.5), ps_p98ll=(np.asarray, 0.0015), hours=(np.asarray, 0.75))
WIDE = dict(ps_srh01=2, ps_ebshear=2, ps_mlcape=2, ps_mlcin=2.5, ps_pwat=2, beam=200 / 120, rank30=2, ps_p98ll=3, hours=2)
MOST = 20


def read(folder):
    m = pd.concat([pd.read_parquet(f) for f in glob.glob(f"{folder}/*.parquet")], ignore_index=True)
    m = m[m.ps_srh01.notna() & m.ps_mlcape.notna() & m.ps_ebshear.notna()].copy()
    m["ps_mlcin"] = m.ps_mlcin.fillna(0)
    m["beam"] = L.height(m["range"], 0.5)
    m["hours"] = m.t / 3600
    m["name"] = m.day + "-" + m.storm.astype(str) + "-" + (m.t // 60 % 1440).astype(str)
    return m


def steps(m):
    return np.stack([f(m[c].to_numpy(float)) / s for c, (f, s) in STEPS.items()], 1)


def apart(a, b):
    """km between two moments' places."""
    return km(a.lat.to_numpy()[:, None], a.lon.to_numpy()[:, None], b.lat.to_numpy(), b.lon.to_numpy())


def candidates(m):
    t = m[m.tor].copy()
    t["off"] = (t.lead - 30).abs()
    t = t.sort_values("off").drop_duplicates(["day", "storm"]).drop_duplicates("tor_id")
    keep = set(t.name)
    lim = np.array([WIDE[c] for c in STEPS])
    for d, g in t.groupby("day"):
        n = m[(m.day == d) & ~m.tor].reset_index(drop=True)
        if not len(n):
            continue
        D = steps(g)[:, None] - steps(n)
        ok = (np.abs(D) <= lim).all(2) & (apart(g, n) >= 30) & (g.ps_id.to_numpy()[:, None] != n.ps_id.to_numpy())
        s = np.where(ok, (D**2).sum(2), np.inf)
        for i in range(len(g)):
            used = set()
            for j in np.argsort(s[i]):
                if not np.isfinite(s[i, j]) or len(used) >= MOST:
                    break
                if n.storm[j] not in used:
                    used.add(n.storm[j])
                    keep.add(n.name[j])
    return m[m.name.isin(keep)]


def look(r):
    try:
        vs = {}
        for d in {dt.datetime.fromtimestamp(r["t"] + q, F.UTC).date() for q in (-400, 80)}:
            vs |= F.volumes(r["radar"], d)
        ks = [k for k in vs if r["t"] - 330 <= k <= r["t"] + 75]
        if not ks:
            return dict(name=r["name"], why="no volume")
        k = max(ks)
        buf = radar.get(f"{L.L2}/{vs[k]}" if hasattr(L, "L2") else f"{radar.L2}/{vs[k]}", {"Range": "bytes=0-5999999"}).content
        u, v = r["u"] / 1000, r["v"] / 1000
        x, y = F.xy(r["radar"], r["lat"], r["lon"])
        x, y = x + u * (k + 30 - r["t"]), y + v * (k + 30 - r["t"])
        half = np.degrees(np.arcsin(min(0.99, K.HALF_KM / max(np.hypot(x, y), K.HALF_KM * 1.02))))
        cuts = L.volume(buf, np.degrees(np.arctan2(x, y)) % 360, half, want=("REF", "VEL"), top=0.75)
        for c in cuts:
            if "VEL" in c:
                q = K.rotation(c, x, y, F.FIRST_KM)
                if q:
                    q = q[0]
                    return dict(name=r["name"], k=k, r_x=q["x"], r_y=q["y"], r_h=q["h"], r_az=q["az"], r_vrot=q["vrot"], r_wide=q["wide"], r_area=q["area"], r_el=q["el"], why="")
        return dict(name=r["name"], k=k, why="no rotation")
    except Exception as e:
        return dict(name=r["name"], why=f"{type(e).__name__}: {e}"[:120])


def part(rs):
    with ThreadPoolExecutor(3) as ex:
        return list(ex.map(look, rs))


if __name__ == "__main__":
    folder, out = sys.argv[1:3]
    n = int(sys.argv[3]) if len(sys.argv) > 3 else 4
    m = candidates(read(folder))
    if os.path.exists(out):
        old = pd.read_parquet(out)
        m = m[~m.name.isin(old.name)]
    print(len(m), "looks,", int(m.tor.sum()), "tornado storms", flush=True)
    rs = m.sort_values(["radar", "t"]).to_dict("records")
    parts = [rs[i : i + 12] for i in range(0, len(rs), 12)]
    with Pool(n) as p:
        got = [x for q in p.imap_unordered(part, parts) for x in q]
    g = m.merge(pd.DataFrame(got), on="name")
    if os.path.exists(out):
        g = pd.concat([old, g], ignore_index=True)
    g.to_parquet(out)
    print(g.why.value_counts().head(8))
