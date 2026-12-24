"""
100 velocity pictures at zero with the outcome hidden (PLAN.md): 50 tornado storms and 50 quiet ones, shuffled.

  python blind.py <sets.parquet> <folder> [processes] [key.json of an earlier round, whose storms are left out]

Writes numbered sheets and key.json; the key is only read after the verdicts are written down.
Left: velocity (green towards the radar, red away), right: reflectivity; 30 km wide, cross: the rotation's middle.
"""
import datetime as dt
import json
import sys
from multiprocessing import Pool

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

import follow as F
import level2 as L
import look as K


def one(j):
    try:
        t0 = j["t"]
        vs = {}
        for d in {dt.datetime.fromtimestamp(t0 - q, F.UTC).date() for q in (900, 0)}:
            vs |= F.volumes(j["radar"], d)
        k = max(q for q in vs if t0 - 700 <= q <= t0 - 20)
        x, y = F.xy(j["radar"], j["lat"], j["lon"])
        x, y = x + j["u"] * (k + 30 - t0), y + j["v"] * (k + 30 - t0)
        half = np.degrees(np.arcsin(min(0.99, K.HALF_KM / max(np.hypot(x, y), K.HALF_KM * 1.02))))
        for c in L.volume(L.fetch(vs[k]), np.degrees(np.arctan2(x, y)) % 360, half, want=("REF", "VEL"), top=0.75):
            r = K.rotation(c, x, y, F.FIRST_KM) if "VEL" in c else None
            if r:
                o, (q, v, _) = r
                return F.grid(q, v, o["x"], o["y"]), F.grid(q, q.other("REF"), o["x"], o["y"]), o["vrot"], (-o["x"], -o["y"])
    except Exception:
        pass
    return None


if __name__ == "__main__":
    src, out = sys.argv[1:3]
    m = pd.read_parquet(src).drop_duplicates("name")
    if len(sys.argv) > 4:
        old = {k[0] for k in json.load(open(sys.argv[4]))}
        m = m[~m.name.isin(old)]
    nt = min(50, int(m.tor.sum()))
    s = pd.concat([m[m.tor].sample(nt, random_state=11), m[~m.tor].sample(100 - nt, random_state=12)]).sample(frac=1, random_state=np.random.SeedSequence().generate_state(1)[0])
    js = s.to_dict("records")
    json.dump([[j["name"], j["radar"], bool(j["tor"])] for j in js], open(f"{out}/key.json", "w"))
    with Pool(int(sys.argv[3]) if len(sys.argv) > 3 else 4) as p:
        g = p.map(one, js, chunksize=2)
    e = F.GRID
    for sheet in range(5):
        f, ax = plt.subplots(5, 8, figsize=(20, 12.8))
        for i in range(20):
            a, b = ax[i // 4, 2 * (i % 4)], ax[i // 4, 2 * (i % 4) + 1]
            n = sheet * 20 + i
            for z in (a, b):
                z.set_xticks([]), z.set_yticks([]), z.set_xlim(-15, 15), z.set_ylim(-15, 15)
            a.set_title(f"{n}" + ("" if g[n] is None else f"  {g[n][2]:.0f} m/s"), fontsize=10)
            if g[n] is None:
                continue
            v, r, _, (rx, ry) = g[n]
            mid = np.nanmedian(v[25:56, 25:56])
            a.pcolormesh(e, e, v - mid, cmap="RdYlGn_r", vmin=-25, vmax=25)
            b.pcolormesh(e, e, r, cmap="turbo", vmin=5, vmax=65)
            u = np.array([rx, ry]) / np.hypot(rx, ry) * 13
            a.annotate("", xy=u, xytext=u * 0.75, arrowprops=dict(arrowstyle="->", color="blue"))
            for z in (a, b):
                z.plot(0, 0, "k+", ms=9)
        f.tight_layout(pad=0.4)
        f.savefig(f"{out}/sheet{sheet}.png", dpi=75)
        plt.close(f)
    print("no picture:", [n for n in range(100) if g[n] is None])
