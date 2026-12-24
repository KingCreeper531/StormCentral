"""The version that is shown or not: a weighted sum of all fields for any report, tornado, hail and wind, and a stated chance per area.
AD_DATA=... python3 final.py cv        fits on three years, applies to the fourth (choose-p-final/), then fits the area chances -> model.json's parts
AD_DATA=... python3 final.py freeze    fits on all choosing days and writes model.json
AD_DATA=... python3 final.py apply proof   applies model.json as it is"""
import sys, time
from concurrent.futures import ProcessPoolExecutor
from lines import *

CUT = .13
KINDS = {"any": "THW", "tornado": "T", "hail": "H", "wind": "W"}
HERE = os.path.dirname(os.path.abspath(__file__))

def few_climatology():
    """What ships: every fourth square, ten-day steps, one byte each (steps of 1/12 in the log), instead of 120 MB."""
    c = np.load(f"{S}/obs/climatology.npy", mmap_mode="r") * 100
    q = np.stack([c[:, i % 73] for i in range(0, 73, 2)], 1)[:, :, 2::4, 2::4]; q = np.where(ndimage.binary_dilation(land(), iterations=6)[2::4, 2::4], q, 0)
    return np.clip(np.round((np.log(q + .1) - math.log(.1)) * 12), 0, 255).astype(np.uint8)

@lru_cache
def _few(): return few_climatology()

def climate_at(t):
    """Chance in percent for the writing nearest in time of day and the ten days' step, spread back over the squares."""
    k = round(((t.hour - 12) % 24) / 3) % 8; i = min(36, ((t - timedelta(hours=t.hour)).timetuple().tm_yday - 1) // 10)
    g = np.exp(_few()[k, i] / 12.0) * .1 - .1
    r, c = np.mgrid[0:ROWS, 0:COLS]
    return ndimage.map_coordinates(g, [np.clip((r - 2) / 4, 0, g.shape[0] - 1), np.clip((c - 2) / 4, 0, g.shape[1] - 1)], order=1)[land()].astype(np.float32)

def table(p, t, names):
    x = np.load(p).astype(np.float32); x[:, names.index("clim")] = climate_at(t); d = derive(x, names); return np.stack(list(d.values()), 1), list(d)

def gather(rs, names, seed):
    def one(a):
        i, (t, _, p) = a; ys = np.stack([target(t, k) for k in KINDS.values()], 1); rng = np.random.default_rng(seed + i); k = ys[:, 0] | (rng.random(len(ys)) < KEEP)
        return table(p, t, names)[0][k], ys[k]
    parts = [one(a) for a in enumerate(rs)]
    x, ys = np.concatenate([p[0] for p in parts]), np.concatenate([p[1] for p in parts]); return x, ys, np.where(ys[:, 0], 1, 1 / KEEP)

def fit_all(rs, names, seed=11):
    x, ys, w = gather(rs, names, seed); mean, sd = x.mean(0), x.std(0); x = (x - mean) / sd; out = {}
    for i, k in enumerate(KINDS):
        m = LogisticRegression(C=.1, max_iter=400).fit(x, ys[:, i], sample_weight=w); out[k] = (m.coef_[0] / sd, float(m.intercept_[0] - (m.coef_[0] * mean / sd).sum()))
    return out

def chances(x, ms): return np.stack([1 / (1 + np.exp(-(x @ w + b))) for w, b in ms.values()], 1).astype(np.float32)

def cv_fold(year):
    names = json.load(open(f"{S}/choose-x/names.json")); rs = files("choose"); [reports(y) for y in range(2021, 2025)]
    ms = fit_all([r for r in rs if r[1][:4] != year], names)
    for t, _, p in [r for r in rs if r[1][:4] == year]: np.save(f"{S}/choose-p-final/{t:%Y%m%d%H}.npy", chances(table(p, t, names)[0], ms))

def found_areas(p):
    """The areas of one writing: labels and, for each, the sum and the peak of the chances of each kind."""
    lab, n = areas(grid(p[:, 0]) >= CUT); v = lab[land()]
    return lab, [np.stack([np.log(p[v == a].sum(0)), np.log(p[v == a].max(0))], 1) for a in range(1, n + 1)]

def area_rows(folder):
    """Every area of a folder: (run, day, numbers by kind, reports by kind inside)."""
    out = []
    for t, d, _ in files(folder):
        lab, ars = found_areas(np.load(f"{S}/{folder}-p-final/{t:%Y%m%d%H}.npy")); rs = reports_between(t + WINDOW[0], t + WINDOW[1])
        for a, f in enumerate(ars, 1):
            ins = [r[1] for r in rs if lab[round(r[3]), round(r[2])] == a]; out.append((t, d, f, [len(ins)] + [ins.count(k) for k in "THW"]))
    return out

if __name__ == "__main__":
    mode = sys.argv[1]; land(); t0 = time.time(); names = json.load(open(f"{S}/choose-x/names.json"))
    if mode == "cv":
        os.makedirs(f"{S}/choose-p-final", exist_ok=True)
        with ProcessPoolExecutor(4) as ex: list(ex.map(cv_fold, ("2021", "2022", "2023", "2024")))
    if mode == "freeze":
        [reports(y) for y in range(2021, 2025)]; rs = files("choose"); ms = fit_all(rs, names); _, cols = table(rs[0][2], rs[0][0], names); rows = area_rows("choose"); stated = {}
        for i, k in enumerate(KINDS):
            m = LogisticRegression(C=10).fit(np.array([r[2][i] for r in rows]), [r[3][i] > 0 for r in rows]); stated[k] = [round(float(v), 4) for v in (*m.coef_[0], m.intercept_[0])]
        json.dump({"cut": CUT, "fields": cols, "weights": {k: [float(f"{v:.6g}") for v in (*w, b)] for k, (w, b) in ms.items()}, "area": stated}, open(f"{HERE}/model.json", "w"), indent=1); print(stated)
    if mode == "apply":
        folder = sys.argv[2]; M = json.load(open(f"{HERE}/model.json")); ms = {k: (np.array(v[:-1]), v[-1]) for k, v in M["weights"].items()}; os.makedirs(f"{S}/{folder}-p-final", exist_ok=True)
        for t, _, p in files(folder): np.save(f"{S}/{folder}-p-final/{t:%Y%m%d%H}.npy", chances(table(p, t, names)[0], ms))
    print(f"[{time.time() - t0:.0f} s]")
