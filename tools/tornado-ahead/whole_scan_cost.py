"""
Seconds for one whole lowest scan: load, unpack, unfold, azimuthal shear, objects.

  python whole_scan_cost.py <jobs.json> <scans>     needs level2.py and look.py of tornado-volume beside it (branch tornado-volume), PATH1
"""
import json, sys, time, os
from multiprocessing import Pool
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.environ["PATH1"] + "/tools/tornado-look"]
import numpy as np
import level2 as L, look as K, radar
from scipy.ndimage import label

FAR = 150
def one(key):
    t = [time.time()]
    try:
        buf = radar.fetch(key)[0]; t.append(time.time())
        cuts = L.volume(buf, 0, 181, want=("REF", "VEL", "SW", "ZDR", "RHO", "PHI"), top=0.75); t.append(time.time())
        c = next(c for c in cuts if "VEL" in c and "REF" in c and len(c["az"]) > 600)
        r = c["VEL_r"]; k = (r > 5) & (r <= FAR); v = c["VEL"][:, k]
        rr = c["REF_r"]; j = np.clip(np.rint((r[k] - rr[0]) / (rr[1] - rr[0])).astype(int), 0, c["REF"].shape[1] - 1)
        ref = c["REF"][:, j]
        v = L.dealias(np.where(np.nan_to_num(ref, nan=-99) >= 5, v, np.nan), c["nyq"]); t.append(time.time())
        az = np.radians(c["az"][0] + np.r_[0, np.cumsum((np.diff(c["az"]) + 180) % 360 - 180)])
        s = K.shear(v.astype(float), az, r[k].astype(float)); t.append(time.time())
        n = label((s >= 0.006) & (np.nan_to_num(ref, nan=-99) >= 20))[1]; t.append(time.time())
        return key, "ok", np.diff(t), n, sorted(x for x in c if len(x) < 4 and x.isupper()), [sorted(x for x in q if len(x) < 4 and x.isupper()) for q in cuts], len(buf), len(c["az"])
    except Exception as e:
        return key, f"{type(e).__name__}: {e}"[:90], None, 0, None, None, 0, 0

if __name__ == "__main__":
    js = json.load(open(sys.argv[1])); r = np.random.default_rng(0)
    keys = [js[i]["key"] for i in r.choice(len(js), int(sys.argv[2]), replace=False)]
    with Pool(4) as p:
        p.map(one, keys[:4], 1)  # compiles
        a = time.time(); got = p.map(one, keys[4:], 1); wall = time.time() - a
    ok = [g for g in got if g[1] == "ok"]
    print(f"{len(got)} scans in {wall:.1f} s on 4 processes: {wall / len(got):.2f} s a scan; usable {len(ok)}")
    d = np.array([g[2] for g in ok])
    for n, x in zip(("load", "unpack", "unfold", "shear", "objects"), d.T): print(f"  {n:8s} mean {x.mean():.2f} s, 95 of 100 below {np.percentile(x, 95):.2f}")
    print("objects a scan: median", np.median([g[3] for g in ok]), "highest", max(g[3] for g in ok), "; MB loaded", round(np.mean([g[6] for g in ok]) / 1e6, 1))
    print("fields of the velocity cut", ok[0][4], "; of the cuts", ok[0][5]); print([g[:2] for g in got if g[1] != "ok"][:5])
