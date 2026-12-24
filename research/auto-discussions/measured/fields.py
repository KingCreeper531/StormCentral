"""One file a run with what the three versions of RULES.md know: the live formula's chance, some fields of the model, and the
measurements less the model spread over the squares. AD_DATA=... python3 fields.py mchoose   (again while files arrive)"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from final import *
from multiprocessing import Pool
from scipy.ndimage import gaussian_filter as gauss, map_coordinates

OWN = ["r_mlcape", "cin", "shear", "cape_shear", "lcl", "td2", "td2_change", "r_uh25_s4", "up_s5", "seen50_moved", "l_clim"]
LIVE = json.load(open(f"{HERE}/model.json"))["weights"]["any"]

def spread(at, v, s, few):
    """The mean of the numbers around, by distance (s squares), drawn to 0 where there are few."""
    n, d = np.zeros((ROWS, COLS)), np.zeros((ROWS, COLS)); np.add.at(n, at, v); np.add.at(d, at, 1.)
    n, d = gauss(n, s), gauss(d, s); return n / (d + few / (2 * math.pi * s * s))

def measured(m, L):
    o = {}; st = np.array([[np.nan if v is None else v for v in r] for r in m["stations"]], float).reshape(-1, 5)
    at = lambda q: np.unravel_index(q.astype(int), (ROWS, COLS))
    # A single sensor that's far off isn't weather.
    st = st[(abs(st[:, 1]) < 12) & (abs(st[:, 2]) < 12)]
    for s in (3, 8):
        o[f"t_{s}"], o[f"td_{s}"] = spread(at(st[:, 0]), st[:, 1], s, 1), spread(at(st[:, 0]), st[:, 2], s, 1)
    w = st[np.isfinite(st[:, 3]) & (np.hypot(st[:, 3], st[:, 4]) < 20)]
    for s in (3, 6):
        u, v = spread(at(w[:, 0]), w[:, 3], s, 1), spread(at(w[:, 0]), w[:, 4], s, 1); o[f"conv_{s}"] = -(np.gradient(u, axis=1) + np.gradient(v, axis=0))
    o["u_6"], o["v_6"] = u, v
    # The air that will be there in the middle of the window comes with the storms' motion.
    r, c = np.mgrid[0:ROWS, 0:COLS].astype(np.float32); mu, mv = (gauss(np.nan_to_num(L[k]), 4) for k in ("mu_2", "mv_2"))
    for k in ("t_3", "td_3", "conv_3"): o[k + "_moved"] = map_coordinates(o[k], [r - mv * 3.6 * 2.5 / KM, c - mu * 3.6 * 2.5 / KM], order=1)
    b = np.array(m["balloons"], float).reshape(-1, 5); q = at(b[:, 0])
    o["b_cape"] = spread(q, np.log((1.14 * b[:, 1] + 200) / (b[:, 2] + 200)), 12, 1); o["b_td"], o["b_shear"] = spread(q, b[:, 3], 12, 1), spread(q, b[:, 4], 12, 1); o["b_here"] = np.full((ROWS, COLS), float(len(b) > 20))
    return o

def work(a):
    t, _, p, raw, m, out = a
    if os.path.exists(out): return
    names = json.load(open(f"{os.path.dirname(p)}/names.json")); x, cols = table(p, t, names); f = lambda n: x[:, cols.index(n)]
    chance = np.clip(chances(x, {"any": (np.array(LIVE[:-1]), LIVE[-1])})[:, 0].astype(np.float64), 1e-5, 1 - 1e-5); o = {"live": np.log(chance / (1 - chance)), **{n: f(n) for n in OWN}}
    for k, v in measured(json.load(open(m)), load(raw)).items(): o[k] = v[land()]
    cape = f("r_mlcape") / 30
    for k in ("td_3", "t_3", "conv_3", "b_cape"): o[k + "_x"] = o[k] * cape
    y = np.stack([v.astype(np.float32) for v in o.values()], 1); np.save(out + ".tmp.npy", y.astype(np.float16)); os.rename(out + ".tmp.npy", out)
    n = f"{os.path.dirname(out)}/names.json"
    if not os.path.exists(n): json.dump(list(o), open(n, "w"))

if __name__ == "__main__":
    folder = sys.argv[1]; land(); few_climatology(); os.makedirs(f"{S}/{folder}-f", exist_ok=True)
    jobs = [(t, d, f"{S}/{folder}-x/{t:%Y%m%d%H}.npy", p, f"{S}/{folder}-m/{t:%Y%m%d%H}.json", f"{S}/{folder}-f/{t:%Y%m%d%H}.npy") for t, d, p in runs(folder)]
    jobs = [j for j in jobs if os.path.exists(j[2]) and os.path.exists(j[4]) and not os.path.exists(j[5])]
    with Pool(int(os.environ.get("PROCS", 4))) as pool:
        for _ in pool.imap_unordered(work, jobs): pass
    print(folder, len(jobs), "new")
