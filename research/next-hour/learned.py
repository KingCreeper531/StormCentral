"""Methods that give chances: blurred optical flow (counted, not trained) and the network.

A chance is stored as 1000 times its square root (score.py, BINS).
"""
import glob, os, sys
import cv2, numpy as np
import methods as M

STORE = os.environ.get("STORE", ".")  # where the tables and weights are

def fine(p): return np.round(np.sqrt(np.clip(p, 0, 1)) * 1000).astype(np.uint16)

def between(a, b, part): return np.round(a * (1 - part) + b * part).astype(np.uint16)

def all_leads(c):
    """40 and 50 minutes, for arrival times, from their neighbors."""
    c[40] = [between(x, y, 10 / 14) for x, y in zip(c[30], c[44])]
    c[50] = [between(x, y, 6 / 16) for x, y in zip(c[44], c[60])]
    c["chance"] = True
    return c

SIGMAS = (1, 2, 3, 5, 8, 12, 18, 26)

def spread(mask, sigma):
    """The share of marked cells around each, by a Gaussian of `sigma` cells (wide ones on a coarser grid)."""
    f = mask.astype(np.float32); k = 1 if sigma < 4 else 2 if sigma < 12 else 5
    if k > 1: f = cv2.resize(f, (M.W // k, M.H // k), interpolation=cv2.INTER_AREA)
    f = cv2.GaussianBlur(f, (0, 0), sigma / k, borderType=cv2.BORDER_CONSTANT)
    return cv2.resize(f, (M.W, M.H), interpolation=cv2.INTER_LINEAR) if k > 1 else f

# What is blurred: optical flow, or the app's own picture (the same motion a phone works out today).
CARRY = {"blurred": M.optical_flow, "blurred_app": M.app_fine}
_tables = {}
def blurred(name):
    def run(s):
        if name not in _tables: _tables[name] = dict(np.load(f"{STORE}/{name}.npz"))
        table, f, out = _tables[name], CARRY[name](s), {}
        for i, l in enumerate(M.SCORED):
            out[l] = [np.take(table["chance"][i, k], fine(spread(f[l] >= 2 * t, SIGMAS[table["sigma"][i, k]]))) for k, t in enumerate(M.THRESHOLDS)]
        return all_leads(out)
    return run

def count_one(job):
    root, day, hour, name = job
    s = M.Start(root, day, hour)
    n = np.zeros((len(M.SCORED), 3, len(SIGMAS), 2, 1001), np.int64)
    if not s.ok: return n
    f = CARRY[name](s)
    for i, l in enumerate(M.SCORED):
        o = s.truth(l)
        if o is None: continue
        m = s.covered & (o != 255)
        for k, t in enumerate(M.THRESHOLDS):
            y = (o >= 2 * t)[m]
            for j, g in enumerate(SIGMAS):
                u = fine(spread(f[l] >= 2 * t, g))[m]
                n[i, k, j] += [np.bincount(u, minlength=1001), np.bincount(u[y], minlength=1001)]
    return n

def fit_blurred(root, starts, name):
    """Count on training days how often echo came at each share, and keep the blur that says most."""
    from concurrent.futures import ProcessPoolExecutor
    from scipy.optimize import isotonic_regression
    with ProcessPoolExecutor(4) as p: n = sum(p.map(count_one, [(root, d, h, name) for d, h in starts]))
    chance, best = np.zeros((len(M.SCORED), 3, 1001), np.uint16), np.zeros((len(M.SCORED), 3), int)
    for i in range(len(M.SCORED)):
        for k in range(3):
            loss = []
            for j in range(len(SIGMAS)):
                a, y = n[i, k, j].astype(float)
                p = isotonic_regression(y / np.maximum(a, 1), weights=np.maximum(a, 1e-6)).x.clip(1e-7, 1 - 1e-7)
                loss.append((-(y * np.log(p) + (a - y) * np.log(1 - p)).sum(), p))
            best[i, k] = min(range(len(loss)), key=lambda j: loss[j][0])
            chance[i, k] = fine(loss[best[i, k]][1])
    np.savez_compressed(f"{STORE}/{name}.npz", chance=chance, sigma=best)
    print("blur in cells, by lead and threshold:\n", np.array(SIGMAS)[best])

def raw(path, blind=False):
    """The network's log odds at the storm's place now, (1, 35, h, w) on whole squares, and the motion. `blind`: without the extras of extra.py. (Function of a start.)"""
    kept = {}
    def run(s):
        import torch, net as N
        if not kept:
            torch.set_num_threads(int(os.environ.get("NET_THREADS", 1)))
            d = torch.load(path, weights_only=True); kept["net"] = n = N.Net(d["dims"], extras=d.get("extras", 0)).eval(); n.load_state_dict(d["net"])
        with torch.inference_mode():
            h, w = 1792, 3584  # whole squares of 32 cells of the half grid
            pad = lambda a: torch.from_numpy(np.pad(a, [(0, 0)] * (a.ndim - 2) + [(0, h - a.shape[-2]), (0, w - a.shape[-1])]))
            past = pad(np.stack([s.past[b] for b in (30, 20, 10, 0)]).astype(np.float32) / 2)[None]
            flow = whole(s.coarse_flow())
            half = torch.nn.functional.interpolate(flow, scale_factor=4, mode="bilinear")
            scans = N.align(past, flow); n = kept["net"].extras; extras = None
            if n:
                p = f"{s.root}/{s.day}/x_{s.hour:02}.npz"; there = os.path.exists(p) and not blind
                z = np.load(p) if there else {"x": np.zeros((n, M.H // 2, M.W // 2), np.uint8), "have": np.zeros(n, bool)}
                extras = N.align_extras(torch.from_numpy(np.pad(z["x"], ((0, 0), (0, (h - M.H) // 2), (0, (w - M.W) // 2))))[None], torch.from_numpy(z["have"])[None], flow)
            # In pieces, because the hour by the sun and the place change across the country.
            out = torch.zeros(1, 35, h, w); R = 64
            minute, day = torch.tensor([s.hour * 60 + 30.0]), torch.tensor([float((np.datetime64(f"{s.day[:4]}-{s.day[4:6]}-{s.day[6:]}") - np.datetime64(f"{s.day[:4]}-01-01")).astype(int) + 1)])
            for y in range(0, h, 256):
                for x in range(0, w, 256):
                    ya, xa, yb, xb = max(0, y - R), max(0, x - R), min(h, y + 256 + R), min(w, x + 256 + R)
                    lat, lon = torch.tensor([55 - (y + 128) * 0.02]), torch.tensor([-130 + (x + 128) * 0.02])
                    r = kept["net"](scans[..., ya:yb, xa:xb], half[..., ya // 2:yb // 2, xa // 2:xb // 2], N.facts(minute, day, lat, lon), extras[..., ya // 2:yb // 2, xa // 2:xb // 2] if n else None)
                    out[..., y:y + 256, x:x + 256] = r[..., y - ya:y - ya + 256, x - xa:x - xa + 256]
        return out, flow
    return run

def whole(c):
    """A motion on squares of 8 x 8, as a tensor for the grid of whole squares."""
    import torch
    return torch.from_numpy(np.pad(c, [(0, 0), (0, 224 - c.shape[1]), (0, 448 - c.shape[2])], mode="edge"))[None]

def carried(out, at):
    """{lead: chances per threshold}, brought to where they belong. `at`: per lead where each cell's echo comes from (net.trace)."""
    import torch, net as N
    at_level = [N.LEVELS.index(t) for t in M.THRESHOLDS]
    with torch.inference_mode():
        return {l: N.pick(torch.sigmoid(out[:, [i * 7 + k for k in at_level]]), at[l], pad="border")[0, :, :M.H, :M.W].numpy() for i, l in enumerate(N.LEADS)}

def network(path, blind=False):
    log_odds = raw(path, blind)
    def run(s):
        import net as N
        out, flow = log_odds(s)
        return all_leads({l: [fine(a) for a in p] for l, p in carried(out, N.trace(flow, N.LEADS)).items()})
    return run

METHODS = {**M.SIMPLE, **{n: blurred(n) for n in CARRY}, **{os.path.basename(p)[:-3]: network(p) for p in glob.glob(f"{STORE}/net_*.pt")}, **{os.path.basename(p)[:-3] + "_blind": network(p, True) for p in glob.glob(f"{STORE}/net_*.pt")}}

if __name__ == "__main__":
    from days import TRAIN
    root = sys.argv[1]
    days = [d for d in TRAIN if os.path.exists(f"{root}/{d}/2350.png")]
    rng = np.random.default_rng(5)
    fit_blurred(root, [(d, int(rng.integers(23))) for d in rng.permutation(days)[:int(sys.argv[2])]], sys.argv[3] if len(sys.argv) > 3 else "blurred")
