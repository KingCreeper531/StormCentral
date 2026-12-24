"""
The count, second half (PLAN.md): the low rotation of the pool's storms over the 30 minutes before zero, then the number of
twins at steps A, B and C. Reads only what the matching needs; no sign is computed.

  python count.py measure <pool.parquet> <out folder> [processes]
  python count.py pairs <pool.parquet> <out folder> <out.parquet>
"""
import datetime as dt
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

import follow as F
import level2 as L
import look as K

BACK = 32
STEPS = {"A": (0.2, 0.2, 100), "B": (0.4, 0.3, 150), "C": (0.6, 0.4, 200)}  # closeness in SD, beam height in km, most km apart
SCORE = ("rot", "trend", "h", "age")


def storm(a):
    """The lowest rotation in each volume, back from zero: [(minutes before zero, vrot, shear, beam height)]."""
    j, out = a
    o = f"{out}/{j['name']}-{j['radar']}.json"
    if os.path.exists(o):
        return 0
    t0, rows = j["t"], []
    try:
        vs = {}
        for d in {dt.datetime.fromtimestamp(t0 - q, F.UTC).date() for q in (BACK * 60 + 600, 0)}:
            vs |= F.volumes(j["radar"], d)
        ks = sorted((k for k in vs if t0 - BACK * 60 - 200 <= k <= t0 - 20), reverse=True)
        x, y = F.xy(j["radar"], j["lat"], j["lon"])
        x0, y0, u, v, t, reach = x, y, j["u"], j["v"], t0, F.FIRST_KM
        with ThreadPoolExecutor(3) as ex:
            for k, buf in zip(ks, ex.map(lambda k: L.fetch(vs[k]), ks)):
                if buf is None:
                    continue
                px, py = x + u * (k + 30 - t), y + v * (k + 30 - t)
                far = np.hypot(px, py)
                half = np.degrees(np.arcsin(min(0.99, K.HALF_KM / max(far, K.HALF_KM * 1.02))))
                n = 0
                for c in L.volume(buf, np.degrees(np.arctan2(px, py)) % 360, half, want=("REF", "VEL"), top=0.75):
                    if "VEL" not in c or c["t"] > t0:
                        continue
                    r = K.rotation(c, x + u * (c["t"] - t), y + v * (c["t"] - t), reach)
                    if not r:
                        continue
                    r, n = r[0], n + 1
                    rows.append([(r["t"] - t0) / 60, r["vrot"], r["az"], r["h"], k])
                    last = r
                if n:
                    if np.hypot(last["x"] - x0 - u * (last["t"] - t0), last["y"] - y0 - v * (last["t"] - t0)) <= 12:
                        x, y, t = last["x"], last["y"], last["t"]
                    reach = F.NEXT_KM
    except Exception as e:  # one broken storm mustn't stop the rest
        rows = {"why": f"{type(e).__name__}: {e}"[:150]}
    json.dump(rows, open(o, "w"))
    return 1


def values(j, out):
    f = f"{out}/{j['name']}-{j['radar']}.json"
    a = json.load(open(f)) if os.path.exists(f) else []
    if isinstance(a, dict) or len(a) < 4:
        return {}
    a = np.array(sorted(a), float)
    a = a[np.isfinite(a[:, 1])]
    if len(a) < 4 or a[-1, 0] < -10:
        return {}
    r = dict(rot=a[-4:, 1].mean(), az=a[-4:, 2].mean() * 1000, h=a[-1, 3], scans=len(a), volume=a[-1, 4])
    if len(a) >= 5 and a[0, 0] <= -20:
        r["trend"] = np.polyfit(a[:, 0], a[:, 1], 1)[0] * 30
    return r


def pairs(m, sd, step, trend=True):
    """Comparisons of a step: closeness is the root mean square of the differences in SD over rotation, trend, beam height, age."""
    near, beam, far = STEPS[step]
    use = [c for c in SCORE if trend or c != "trend"]
    t, q = m[m.tor], m[~m.tor]
    p = q.merge(t[["event", "radar", "volume", *SCORE, "az"]], on=["event", "radar"], suffixes=("", "_t"))
    p["far"] = np.sqrt(np.mean([((p[c] - p[c + "_t"]) / sd[c]) ** 2 for c in use], 0))
    ok = (p.far <= near) & (abs(p.h - p.h_t) <= beam) & (p.gap <= far) & (p.volume == p.volume_t)
    return p[ok].sort_values("far").groupby("event").head(3)


if __name__ == "__main__":
    what, src, out, *a = sys.argv[1:]
    m = pd.read_parquet(src)
    if what == "measure":
        os.makedirs(out, exist_ok=True)
        js = m.sort_values(["radar", "t"]).to_dict("records")
        with Pool(int(a[0]) if a else 4) as p:
            print(sum(p.imap_unordered(storm, [(j, out) for j in js], chunksize=2)), "of", len(js), "new")
    else:
        m = m.join(pd.DataFrame([values(j, out) for j in m.to_dict("records")], index=m.index))
        m.to_parquet(a[0])
        g = m[m.rot.notna() & m.trend.notna()]
        sd = {c: g.loc[g.tor, c].std() for c in SCORE}
        both = g.groupby("event").tor.agg(["any", "all"])
        print("storms measured", len(g), "of", len(m), "| events with both sides", int((both["any"] & ~both["all"]).sum()), "| SD", {k: round(v, 2) for k, v in sd.items()})
        for s in STEPS:
            p = pairs(g, sd, s)
            print(s, "comparisons", len(p), "tornado storms", p.event.nunique(), "days", p.day.nunique())
