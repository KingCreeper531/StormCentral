"""Many made-up tornadoes for each question. Writes results/made-up.json and prints a table."""
import json, os, sys
os.environ["OMP_NUM_THREADS"] = "1"
os.environ["OPENBLAS_NUM_THREADS"] = "1"
from multiprocessing import Pool
import numpy as np
from made_up_tornado import trial

N = int(sys.argv[1]) if len(sys.argv) > 1 else 200
PERFECT = dict(position=0.5, compass=0.1, clock=0.02, zoom_known=True, map_error=0.5, landmarks=6, outline_px=1, edge_bias=0, shake=0)
T = {}
for n in (2, 3, 5, 8): T[f"nearly perfect phones, {n}"] = dict(n=n, **PERFECT)
for n in (1, 2, 3, 5, 8): T[f"ordinary phones, 3 known things on the ground, {n}"] = dict(n=n)
for n in (2, 3, 5, 8): T[f"compass only, no ground, {n}"] = dict(n=n, landmarks=0)
for c in (5, 20): T[f"compass only {c} deg, 5"] = dict(compass=c, landmarks=0)
for c in (5, 20): T[f"compass {c} deg but 3 known things, 5"] = dict(compass=c)
for k in (1, 2, 5): T[f"{k} known things, 5"] = dict(landmarks=k)
for p in (5, 30, 100): T[f"position {p} m, 5"] = dict(position=p)
for c in (0.1, 5, 15): T[f"clock {c} s, 5"] = dict(clock=c)
T["compass only, zoom known, 5"] = dict(landmarks=0, zoom_known=True)
T["3 known things, 1 mixed up, 5"] = dict(mixed_up=1)
T["5 known things, 1 mixed up, 5"] = dict(landmarks=5, mixed_up=1)
T["3 phones: position 30 m, compass 20 deg, clock 5 s, 3 known things"] = dict(n=3, position=30, compass=20, clock=5)
T["2 phones on one road, 60 deg apart"] = dict(n=2, spread=60)
T["2 phones, 90 deg apart"] = dict(n=2, spread=90)
for sky in ("clear", "haze", "rain", "heavy rain"): T[f"outline read from made-up pictures, {sky}, 5"] = dict(pixels=sky)
T["outline read from made-up pictures, haze, 3"] = dict(n=3, pixels="haze")
T["zoom known, 5"] = dict(zoom_known=True)
T["shaking 0.3 deg left over, 5"] = dict(shake=0.3)
for a, b in ((1000, 2500), (5000, 10000)): T[f"{a // 1000} to {b / 1000:g} km away, 5"] = dict(near=a, far=b)
for p in (8, 20): T[f"rain or haze: outline {p} px, 5"] = dict(outline_px=p, edge_bias=0.1 if p == 8 else 0.2)
T["lower half hidden for half of them, 5"] = dict(hidden=0.5)
for a in (15, 30, 60, 90, 120):
    T[f"all within {a} deg, 3"] = dict(n=3, spread=a)
    T[f"all within {a} deg, 5"] = dict(n=5, spread=a)
for n in (1, 2, 3): T[f"with the surveyed path (40 m), {n}"] = dict(n=n, path=40.0)
T["everything bad at once, 5"] = BAD = dict(position=30, compass=20, clock=5, landmarks=1, outline_px=8, edge_bias=0.1, shake=0.15, hidden=0.5, spread=120)
T["everything bad at once, 8"] = dict(n=8, **BAD)
T["everything bad, but 3 known things, 5"] = {**BAD, "landmarks": 3}


def one(a):
    name, i = a
    try: return name, trial(1000 + i, **T[name])
    except Exception as e: return name, dict(failed=repr(e))


if __name__ == "__main__":
    got = {k: [] for k in T}
    with Pool(4) as p:
        for k, r in p.imap_unordered(one, [(k, i) for k in T for i in range(N)], 8): got[k].append(r)
    out = {}
    print(f"{'(made-up scenes, ' + str(N) + ' each)':66s} useful  position m   any height  width      height     tilt deg  yaw  fail said")
    for k, rs in got.items():
        ok = [r for r in rs if "failed" not in r]
        m = {f: [round(float(np.quantile([r[f] for r in ok], q)), 4) for q in (0.5, 0.9)] for f in ok[0]}
        m["useful"] = round(sum(r["useful"] for r in ok) / len(rs), 3)
        m["failed"] = len(rs) - len(ok)
        m["within_twice_said"] = round(float(np.mean([r["position"] < 2 * r["said"] for r in ok])), 3)
        m["scenes"] = len(rs)
        out[k] = dict(settings=T[k], **m)
        f = lambda x, s=1, d=0: "/".join(f"{v * s:.{d}f}" for v in m[x])
        print(f"{k:66s} {m['useful'] * 100:4.0f}%  {f('position'):>11s} {f('position_worst'):>11s}  {f('width', 100):>7s}%  {f('height', 100):>7s}%  {f('tilt', 1, 1):>9s} {f('yaw', 1, 1):>8s} {m['failed']} {m['within_twice_said']:.2f}")
    os.makedirs("results", exist_ok=True)
    json.dump(dict(scenes=N, note="made-up tornadoes; [median, 90th percentile]", rows=out), open("results/made-up.json", "w"), indent=1)
