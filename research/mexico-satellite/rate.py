"""NOAA's rain rate on the same grid and moments: the newest file finished by then. python rate.py DATA SET"""
import glob, os, sys, time
from concurrent.futures import ProcessPoolExecutor
import numpy as np
import fetch

def one(a):
    t, data, which = a; path = f"{data}/{which}/{t:%Y%m%d%H%M}.npz"; out = f"{data}/rate-{which}/{t:%Y%m%d%H%M}.npz"
    if not os.path.exists(path) or os.path.exists(out): return "skip"
    try:
        k = fetch.goes(("ABI-L2-RRQPEF", "OR_"), t - 45 * fetch.MIN, t)[-1][1]; c13 = np.load(path)["sat"][4].astype(np.float32)
        r = fetch.sample(fetch.nc(fetch.get(fetch.GOES + k)), fetch.height(np.where(c13 == 0, np.nan, c13 / 1.5 + 170)), "RRQPE")
        np.savez_compressed(out, rate=np.clip(np.nan_to_num(r) * 10, 0, 65000).astype(np.uint16)); return "ok"
    except Exception as e: return f"{t} {type(e).__name__}: {e}"

if __name__ == "__main__":
    data, which = sys.argv[1:]; assert which != "test" or os.environ.get("OPEN_TEST") == "1"
    os.makedirs(f"{data}/rate-{which}", exist_ok=True); t0 = time.time()
    with ProcessPoolExecutor(3) as ex: r = list(ex.map(one, [(t, data, which) for t in fetch.moments(which)]))
    print(r.count("ok"), "ok", [x for x in r if x not in ("ok", "skip")][:5], f"{time.time() - t0:.0f}s")
