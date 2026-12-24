"""One file a run with what every method may know at a square: <folder>-x/<run>.npy, land squares by feature, float16.
Usage: AD_DATA=... python3 features.py choose   (again and again while files arrive: it does what's new)"""
import sys
from multiprocessing import Pool
from common import *
from scipy.ndimage import gaussian_filter as gauss, maximum_filter as top, map_coordinates

STORM = ["uh25", "uh02", "ref", "up", "wind", "hail", "hailLow", "ltng"]
# A wide smoothing of a peaked number is ruled by its few highest squares: smooth its root instead.
ROOT = {"uh25", "uh02", "hail", "hailLow", "ltng", "up"}
def disc(r):
    y, x = np.mgrid[-r:r + 1, -r:r + 1]; return np.hypot(x, y) <= r + .2
AIR = ["mlcape", "mlcin", "mucape", "sbcape", "sbcin", "cape3", "srh3", "srh1", "esrh", "t2", "td2", "pwat"]

def build(L, t, clim):
    o = {}
    for n in STORM:
        h = np.nan_to_num(np.stack([L[f"{n}_{k}"] for k in (3, 4, 5, 6, 7)])); m = h.max(0)
        if n == "ref": m = np.clip(m, 0, None)
        o[f"{n}_max2"] = top(m, footprint=disc(2)); q = np.sqrt(np.clip(m, 0, None)) if n in ROOT else m
        o[f"{n}_s2"], o[f"{n}_s5"] = gauss(q, 2), gauss(q, 5)
        if n == "uh25":
            o["uh_max0"] = m
            for thr in (25, 75): o[f"uh{thr}_s4"], o[f"uh{thr}_s7"] = gauss((m >= thr) * 1., 4), gauss((m >= thr) * 1., 7)
        if n == "ref":
            near = np.stack([top(x, footprint=disc(2)) for x in h]); o["ref40_hours"] = (near >= 40).sum(0); o["ref50_hours"] = (near >= 50).sum(0)
    for n in AIR:
        a, b = np.nan_to_num(L[f"{n}_2"]), np.nan_to_num(L[f"{n}_5"]); o[n] = gauss((a + b) / 2, 1)
        if n in ("mlcape", "mucape", "td2"): o[n + "_change"] = gauss(b - a, 1)
        if n in ("mlcape", "mucape"): o[n + "_s5"] = gauss((a + b) / 2, 5)
    sh = [np.hypot(L[f"su_{h}"], L[f"sv_{h}"]) for h in (2, 5)]; o["shear"] = gauss((sh[0] + sh[1]) / 2, 1)
    o["lcl"] = gauss(np.clip(125 * (L["t2_2"] - L["td2_2"] + L["t2_5"] - L["td2_5"]) / 2, 0, None), 1)
    t7, t5 = (L["t700_2"] + L["t700_5"]) / 2, (L["t500_2"] + L["t500_5"]) / 2
    o["lapse"] = gauss((t7 - t5) / (29.27 * (t7 + t5) / 2 * math.log(7 / 5) / 1000), 1); o["t500"] = gauss(t5, 1)
    o["scp"], o["stp"] = composites(L)
    seen, mesh = np.clip(np.nan_to_num(L["seen"]), 0, None), np.clip(np.nan_to_num(L["mesh"]), 0, None)
    o["seen_max2"], o["mesh_max2"] = top(seen, footprint=disc(2)), top(mesh, footprint=disc(2))
    s50, m1 = gauss((seen >= 50) * 1., 2), gauss(np.sqrt(mesh), 2)
    o["seen50_s2"], o["seen50_s6"], o["mesh_s2"], o["mesh_s6"] = s50, gauss((seen >= 50) * 1., 6), m1, gauss(np.sqrt(mesh), 6)
    # Where storms seen on radar now would be in the window, carried along with the model's storm motion.
    r, c = np.mgrid[0:ROWS, 0:COLS].astype(np.float32); mu, mv = gauss(np.nan_to_num(L["mu_2"]), 4), gauss(np.nan_to_num(L["mv_2"]), 4)
    moved = [[map_coordinates(f, [r - mv * 3.6 * h / KM, c - mu * 3.6 * h / KM], order=1) for h in (1, 2, 3.5, 5)] for f in (s50, m1)]
    o["seen50_moved"], o["mesh_moved"] = np.max(moved[0], 0), np.max(moved[1], 0)
    k = (t.hour - 12) % 24 // 3; o["clim"] = clim[k, min(72, ((t - timedelta(hours=t.hour)).timetuple().tm_yday - 1) // 5)] * 100
    return o

def work(a):
    t, _, p, out = a
    if os.path.exists(out): return
    o = build(load(p), t, CLIM); x = np.stack([v[land()] for v in o.values()], 1)
    x = np.clip(np.nan_to_num(x), -6e4, 6e4).astype(np.float16)
    np.save(out + ".tmp.npy", x); os.rename(out + ".tmp.npy", out)
    n = f"{os.path.dirname(out)}/names.json"
    if not os.path.exists(n): json.dump(list(o), open(n, "w"))

if __name__ == "__main__":
    folder = sys.argv[1]; land(); CLIM = np.load(f"{S}/obs/climatology.npy", mmap_mode="r"); os.makedirs(f"{S}/{folder}-x", exist_ok=True)
    jobs = [(t, d, p, f"{S}/{folder}-x/{t:%Y%m%d%H}.npy") for t, d, p in runs(folder)]; jobs = [j for j in jobs if not os.path.exists(j[3])]
    with Pool(int(os.environ.get("PROCS", 4))) as pool:
        for i, _ in enumerate(pool.imap_unordered(work, jobs)): pass
    print(folder, len(jobs), "new")
