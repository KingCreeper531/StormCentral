"""Channel 5 (near infrared, by day) on the same grid and moments, from the same scan. python near.py DATA SET"""
import os, sys, time
from concurrent.futures import ProcessPoolExecutor
import numpy as np
import fetch, net

def one(a):
    t, data, which = a; path = f"{data}/{which}/{t:%Y%m%d%H%M}.npz"; out = f"{data}/near-{which}/{t:%Y%m%d%H%M}.npy"
    if not os.path.exists(path) or os.path.exists(out): return "skip"
    if net.sun(t).max() < 0.05: return "night"
    try:
        z = np.load(path); scan = fetch.D.datetime.strptime(str(z["scan"])[:12], "%Y%m%d%H%M"); c13 = z["sat"][4].astype(np.float32)
        k = fetch.keys(fetch.GOES, f"ABI-L2-CMIPC/{scan:%Y/%j/%H}/OR_ABI-L2-CMIPC-M6C05_G19_s{scan:%Y%j%H%M}")[0]
        r = fetch.sample(fetch.nc(fetch.get(fetch.GOES + k)), fetch.height(np.where(c13 == 0, np.nan, c13 / 1.5 + 170)))
        np.save(out, np.where(np.isnan(r), 0, np.clip(r * 250, 1, 255)).astype(np.uint8)); return "ok"
    except Exception as e: return f"{t} {type(e).__name__}: {e}"

if __name__ == "__main__":
    data, which = sys.argv[1:]; assert which != "test" or os.environ.get("OPEN_TEST") == "1"
    os.makedirs(f"{data}/near-{which}", exist_ok=True); t0 = time.time()
    with ProcessPoolExecutor(3) as ex: r = list(ex.map(one, [(t, data, which) for t in fetch.moments(which)]))
    print(which, r.count("ok"), "ok", r.count("night"), "night", [x for x in r if x not in ("ok", "skip", "night")][:5], f"{time.time() - t0:.0f}s")
