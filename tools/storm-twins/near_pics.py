"""
Gate 1 (FIRST-STEP.md): 100 storms of their own at zero, mixed, the outcome hidden.

  python near_pics.py draw <sets.parquet> <folder for the sheets> <key.json>
  python near_pics.py count <key.json> <verdicts A.csv> <verdicts B.csv>          n,says (S, L, N or M)

Left the wind less its middle (green towards the radar, red away), right the echo; 30 km wide, circle: the rotation, arrow: to the radar.
"""
import json
import os
import sys

import numpy as np
import pandas as pd

if sys.argv[1] == "draw":
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    s = pd.read_parquet(sys.argv[2])
    s = s[~s.line].sort_values("tor", ascending=False).drop_duplicates("name")
    s = s[~(s.duplicated(["day", "site", "lat", "lon"]))]
    nt = min(50, int(s.tor.sum()))
    q = s[~s.tor]
    nq = min(100 - nt, len(q))
    p = pd.concat([s[s.tor].sample(nt, random_state=11), q.sample(nq, random_state=12)])
    p = p.sample(frac=1, random_state=int.from_bytes(os.urandom(4), "big"))
    out = sys.argv[3]
    os.makedirs(out, exist_ok=True)
    json.dump([[a, bool(b)] for a, b in zip(p["name"], p["tor"])], open(sys.argv[4], "w"))
    P = p.to_dict("records")
    for b in range(0, len(P), 10):
        f, ax = plt.subplots(4, 5, figsize=(20, 16.6))
        for w in ax.flat:
            w.axis("off")
        for m, r in enumerate(P[b : b + 10]):
            z, a = np.load(r["file"] + ".npz"), json.load(open(r["file"] + ".json"))["rotations"][r["n"]]
            v, e = z[f"v{r['n']}"].astype(float), z[f"e{r['n']}"].astype(float)
            g = np.arctan2(-a["x"], -a["y"])
            for w, x, cm, lo, hi, what in ((ax[2 * (m // 5), m % 5], v - np.nanmedian(v), "RdYlGn_r", -25, 25, "wind"), (ax[2 * (m // 5) + 1, m % 5], e, "turbo", 0, 65, "echo")):
                w.imshow(x, origin="lower", extent=(-15.25, 15.25, -15.25, 15.25), cmap=cm, vmin=lo, vmax=hi, interpolation="nearest")
                w.plot(0, 0, "o", ms=30, mfc="none", mec="k", mew=1.5)
                w.arrow(-12, -12, 4 * np.sin(g), 4 * np.cos(g), width=0.25, color="k")
                w.set_title(f"{b + m} {what}", fontsize=15, pad=3)
        f.subplots_adjust(0.005, 0.005, 0.995, 0.975, 0.02, 0.07)
        f.savefig(f"{out}/{b:03d}.png", dpi=75)
        plt.close(f)
    print(len(P), "pictures drawn")
else:
    key = json.load(open(sys.argv[2]))
    t = np.array([k[1] for k in key])
    V = [pd.read_csv(f).set_index("n").says.reindex(range(len(key))).to_numpy() for f in sys.argv[3:5]]
    print("pictures", len(key), "tornado storms", int(t.sum()), "| the viewers say the same at", round(100 * np.mean(V[0] == V[1])), "of 100")
    ok = True
    for name, v in zip("AB", V):
        share = lambda c: (100 * np.mean(v[t] == c), 100 * np.mean(v[~t] == c))
        print("viewer", name, "; ".join(f"{c}: tornado {share(c)[0]:.0f}, quiet {share(c)[1]:.0f}" for c in "SLNM"), f"| false ones differ by {abs(np.subtract(*share('N'))):.1f} points")
        ok &= abs(np.subtract(*share("N"))) <= 10
    print("GATE 1:", "PASSED" if ok else "FAILED")
