"""Only two cameras: which angle between them works, and what a wrong clock costs. Made-up tornadoes -> results/two-sides.json (about a minute)"""
import json, os
os.environ["OMP_NUM_THREADS"] = os.environ["OPENBLAS_NUM_THREADS"] = "1"
from multiprocessing import Pool
import numpy as np
from made_up_tornado import trial

T = {f"{s} deg apart": dict(n=2, spread=s) for s in (30, 60, 90, 120, 150, 180)}
B = dict(n=2, spread=90)
T |= {"90 deg, surveyed path (50 m)": dict(B, path=50.0), "180 deg, surveyed path (50 m)": dict(n=2, spread=180, path=50.0), "90 deg, 2 known things": dict(B, landmarks=2),
      "90 deg, clock 5 s": dict(B, clock=5.0), "90 deg, clock 15 s": dict(B, clock=15.0)}


def one(a): return trial(a[1], **T[a[0]])


if __name__ == "__main__":
    out = {}
    with Pool(4) as p:
        for k in T:
            r = p.map(one, [(k, i) for i in range(120)], 5)
            out[k] = dict(settings=T[k], useful=round(float(np.mean([x["useful"] for x in r])), 3), within_twice_said=round(float(np.mean([x["off_by"] < 2 for x in r])), 3),
                          **{f: [round(float(np.quantile([x[f] for x in r], q)), 3) for q in (.5, .9)] for f in ("position", "width", "height", "tilt")})
            print(k, out[k])
    json.dump(dict(scenes=120, note="made-up tornadoes; [median, 90th percentile]", rows=out), open("results/two-sides.json", "w"), indent=1)
