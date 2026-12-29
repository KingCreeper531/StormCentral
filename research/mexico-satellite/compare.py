"""Every method at every cut-off on the days of a set, counted by day. python compare.py DATA SET NETWORK OUT [every nth moment]"""
import collections, os, pickle, re, sys, time
os.environ.setdefault("XLA_FLAGS", "--xla_cpu_multi_thread_eigen=false intra_op_parallelism_threads=1")
from concurrent.futures import ProcessPoolExecutor
import numpy as np
import fetch, net, score

STORM = {"net": [.2, .25, .3, .325, .35, .375, .4, .45, .5, .6], "rate": [100], "plain": [200, 205, 210]}
RAIN = {"net": [.2, .3, .4, .5, .6, .7], "rate": [5], "plain": [225, 235, 245]}

# What goes to the test, chosen on the choosing days (RULES.md).
FINAL = {"storm": {"net": [.35], "rate": [100], "plain": [200]}, "rain": {"net": [.7], "rate": [5], "plain": [225]}}

def start(data, which, weights):
    global P, A, SEEN, BORDER, DATA, SET
    P = net.load(weights) if os.path.exists(weights) else None; A = score.Airports(f"{data}/airports-{which.removesuffix("45")}.json"); DATA, SET = data, which
    SEEN = net.near(np.load(f"{data}/sites.npy"), 230); BORDER = SEEN & score.border(0, 0)

def groups(t, s):
    el = A.at[s][2]; lo = A.at[s][1]; sun = net.sun(t)[int((fetch.N - A.at[s][0]) / fetch.STEP), int((lo - fetch.W) / fetch.STEP)]
    g = ["all", "May-Oct" if 5 <= t.month <= 10 else "Nov-Apr", "day" if sun > 0 else "night"]
    if el is not None: g += ["coast"] * (el < 200) + ["highland"] * (el > 1000)
    return g

def one(t):
    p = f"{DATA}/{SET}/{t:%Y%m%d%H%M}.npz"
    if not os.path.exists(p): return None
    z, x = net.moment(DATA, SET, t); r = z["radar"]; k13 = np.where(z["sat"][4] == 0, 300, z["sat"][4] / 1.5 + 170); often = score.often(z["flash"]); light = z["flash"] > 0
    f = f"{DATA}/rate-{SET}/{t:%Y%m%d%H%M}.npz"; rate = np.load(f)["rate"] if os.path.exists(f) else None
    # Every method on the same moments: NOAA's rain rate is missing on a few days.
    if rate is None: return None
    q = net.chance(P, net.inputs(x)) if P else None; air = list(A.moment(t)); out = collections.defaultdict(lambda: np.zeros(4))
    s, r_ = (FINAL["storm"], FINAL["rain"]) if SET == "test" else (STORM, RAIN)
    for kind, cuts, dbz in (("storm", s, 35), ("rain", r_, 20)):
        n = kind == "storm"
        for m, cs in cuts.items():
            if (m == "net" and q is None) or (m == "rate" and rate is None): continue
            for c in cs:
                shown = q[..., 1 if n else 0] >= c if m == "net" else rate >= c if m == "rate" else k13 <= c
                if m == "plain": shown = shown | light
                if m == "net": shown = shown | often
                key = (kind, m, c)
                out[(*key, "radar", "border")] += score.against_radar(shown, r, BORDER, dbz); out[(*key, "radar", "everywhere")] += score.against_radar(shown, r, SEEN, dbz)
                out[(*key, "cells", "border")] += score.against_radar(shown, r, BORDER, dbz, 0.1)
                near, over = score.within(shown, 15), score.within(shown, 4)
                for s, i, j, bad, rain, ts, wet in air:
                    for want, yes in ((("storm", bad),) if n else (("rain", rain), ("steady", rain and not ts))):
                        a = np.array([yes and near[i, j], yes, over[i, j] and wet is False, over[i, j] and wet is not None], float)
                        if a.any():
                            for g in groups(t, s): out[(*key, want, g)] += a
    return t.date().isoformat(), dict(out)

def table(res, keep=None):
    days = sorted({d for d, _ in res}); keys = sorted({k for _, o in res for k in o}, key=str); by = {k: {d: np.zeros(4) for d in days} for k in keys}
    for d, o in res:
        for k, v in o.items(): by[k][d] += v
    return by

if __name__ == "__main__":
    data, which, weights, out = sys.argv[1:5]; assert which != "test" or os.environ.get("OPEN_TEST") == "1"
    ts = fetch.moments(which)[:: int(sys.argv[5]) if len(sys.argv) > 5 else 1]; t0 = time.time()
    with ProcessPoolExecutor(int(os.environ.get("JOBS", 4)), initializer=start, initargs=(data, which, weights)) as ex: res = [r for r in ex.map(one, ts, chunksize=4) if r]
    by = table(res); pickle.dump(by, open(out, "wb")); print(len(res), "moments", f"{time.time() - t0:.0f}s")
    for k, v in by.items():
        c = sum(v.values())
        if k[4] in ("all", "border", "everywhere"): print(f"{k[0]:5} {k[1]:5} {k[2]:>5} {k[3]:6} {k[4]:10} found {score.found(c):.0%} of {c[1]:.0f}, false {score.false(c):.0%} of {c[3]:.0f}, both {score.both(c):.2f}")
