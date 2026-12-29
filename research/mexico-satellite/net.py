"""The network: a small U-Net that gives each cell a chance of rain (20 dBZ) and of a storm (35 dBZ). python net.py DATA OUT STEPS"""
import json, os, pickle, sys, time
import jax, jax.numpy as jnp, numpy as np, optax
import fetch

W = (24, 32, 48, 64)

def near(sites, km):
    """Cells within km of a radar."""
    la, lo = np.radians(fetch.LATG), np.radians(fetch.LONG); out = np.zeros(la.shape, bool)
    for a, b in np.radians(sites):
        out |= 12742 * np.arcsin(np.sqrt(np.sin((la - a) / 2) ** 2 + np.cos(la) * np.cos(a) * np.sin((lo - b) / 2) ** 2)) <= km
    return out

def sun(t):
    """The sine of the sun's height over each cell."""
    n = t.timetuple().tm_yday; d = np.radians(-23.44 * np.cos(2 * np.pi * (n + 10) / 365)); h = np.radians((t.hour + t.minute / 60 - 12) * 15 + fetch.LONG)
    return np.sin(np.radians(fetch.LATG)) * np.sin(d) + np.cos(np.radians(fetch.LATG)) * np.cos(d) * np.cos(h)

def raw(z, t, near=None):
    """What goes in, as whole numbers: 8 infrared pictures, flashes, groups, the sun, channel 5 (0 where there is none)."""
    x = [*z["sat"], z["flash"], z["group"], np.clip(sun(t), 0, 1) * 255, np.zeros_like(z["flash"]) if near is None else near]
    return np.stack([a.astype(np.uint8) for a in x], -1)

def inputs(x):
    """Channels last. Pictures 0 to about 1, differences that tell a storm's top, its change, lightning, the sun, channel 5."""
    s = x[..., :8].astype(np.float32); k = np.where(s == 0, 300, s / 1.5 + 170); c7, c8, c10, c11, c13, c15, a, b = np.moveaxis(k, -1, 0); f, g, sun, near = np.moveaxis(x[..., 8:].astype(np.float32), -1, 0)
    return np.stack([(300 - c13) / 60, (260 - c8) / 30, (280 - c10) / 40, (c8 - c13) / 30, (c11 - c13) / 5, (c13 - c15) / 5, np.clip(c7 - c13, -10, 40) / 20, (c13 - a) / 15, (c13 - b) / 15, np.log1p(f), np.log1p(g) / 2, sun / 255, near / 250], -1).astype(np.float32)

def moment(data, which, t):
    """A moment's file and what goes into the network."""
    z = np.load(f"{data}/{which}/{t:%Y%m%d%H%M}.npz"); n = f"{data}/near-{which}/{t:%Y%m%d%H%M}.npy"
    return z, raw(z, t, np.load(n) if os.path.exists(n) else None)

def init(key, n=13):
    p = {}
    def conv(name, a, b, zero=0.0):
        nonlocal key
        key, k = jax.random.split(key); p[name] = (jax.random.normal(k, (3, 3, a, b)) * np.sqrt(2 / (9 * a)), jnp.full(b, zero))
    prev = n
    for i, w in enumerate(W): conv(f"d{i}a", prev, w); conv(f"d{i}b", w, w); prev = w
    for i in range(len(W) - 2, -1, -1): conv(f"u{i}", prev + W[i], W[i]); prev = W[i]
    conv("out", prev, 2, -4.0)
    return p

def c(p, x):
    return jax.lax.conv_general_dilated(x, p[0], (1, 1), "SAME", dimension_numbers=("NHWC", "HWIO", "NHWC")) + p[1]

def net(p, x):
    skip = []
    for i in range(len(W)):
        if i: x = jax.lax.reduce_window(x, -jnp.inf, jax.lax.max, (1, 2, 2, 1), (1, 2, 2, 1), "VALID")
        x = jax.nn.relu(c(p[f"d{i}b"], jax.nn.relu(c(p[f"d{i}a"], x)))); skip.append(x)
    for i in range(len(W) - 2, -1, -1):
        x = jnp.repeat(jnp.repeat(x, 2, 1), 2, 2); x = jax.nn.relu(c(p[f"u{i}"], jnp.concatenate([x, skip[i]], -1)))
    return c(p["out"], x)

def loss(p, x, y, m):
    """How wrong the chances are (log loss), and how badly the shown area overlaps (soft Dice): storms are rare."""
    z = net(p, x); q = jax.nn.sigmoid(z); m = m[..., None]; n = m.sum() + 1
    bce = (m * optax.sigmoid_binary_cross_entropy(z, y) * jnp.array([1.0, 4.0])).sum() / n
    dice = 1 - (2 * (m * q * y).sum((0, 1, 2)) + 50) / ((m * (q + y)).sum((0, 1, 2)) + 50)
    return 5 * bce + dice.mean()

def chance(p, x):
    """A whole picture; its edges are filled up to a multiple of 8."""
    h, w = x.shape[:2]; x = np.pad(x, ((0, -h % 8), (0, -w % 8), (0, 0)), "edge")
    return np.asarray(jax.nn.sigmoid(run(p, x[None])))[0, :h, :w]
run = jax.jit(net)

def load(path):
    if path.endswith(".pkl"): return pickle.load(open(path, "rb"))
    z = np.load(path); return {k[:-2]: (z[k], z[k[:-2] + ".1"]) for k in z.files if k.endswith(".0")}

def main(data, out, steps):
    seen = near(np.load(f"{data}/sites.npy"), 230); files = [(s, t) for s in ("train", "train90") for t in fetch.moments(s) if os.path.exists(f"{data}/{s}/{t:%Y%m%d%H%M}.npz")]; rng = np.random.default_rng(1)
    t0 = time.time()
    # On disk, not in memory: all tiles together are larger than that.
    if not os.path.exists(f"{data}/tiles.json"):
        n = 0
        with open(f"{data}/x.bin", "wb") as X, open(f"{data}/y.bin", "wb") as Y, open(f"{data}/m.bin", "wb") as M:
            for which, t in files:
                z, x = moment(data, which, t); r = z["radar"]; m = seen & (r < 255)
                # Tiles of 128: every one with a storm, and one in six of the others, which weigh three times as much.
                for i in range(0, 384, 64):
                    for j in range(0, 848, 64):
                        a = np.s_[i:i + 128, j:j + 128]; mm = m[a]
                        if mm.mean() < 0.3: continue
                        storm = ((r[a] >= 35) & mm).sum() >= 8
                        if not storm and rng.random() > 1 / 6: continue
                        X.write(x[a].tobytes()); Y.write(r[a].tobytes()); M.write((mm * (1 if storm else 3)).astype(np.uint8).tobytes()); n += 1
        json.dump(n, open(f"{data}/tiles.json", "w"))
    n = json.load(open(f"{data}/tiles.json")); T = lambda name, kind, *more: np.memmap(f"{data}/{name}.bin", kind, "r", shape=(n, 128, 128, *more))
    X, Y, M = T("x", np.uint8, 12), T("y", np.uint8), T("m", np.uint8); print(len(files), "moments", n, "tiles", f"{X.nbytes / 1e9:.1f} GB", f"{time.time() - t0:.0f}s", flush=True)
    p = init(jax.random.PRNGKey(0)); B = 16
    est = steps; opt = optax.adamw(optax.warmup_cosine_decay_schedule(1e-4, 2e-3, 200, max(est, 400), 2e-5), weight_decay=1e-4); st = opt.init(p)
    @jax.jit
    def step(p, st, x, y, m):
        l, g = jax.value_and_grad(loss)(p, x, y, m); u, st = opt.update(g, st, p); return optax.apply_updates(p, u), st, l
    t0, ls = time.time(), []
    for n in range(est):
        k = np.sort(rng.integers(0, len(X), B)); x, y, m = inputs(X[k]), Y[k], M[k].astype(np.float32)
        if rng.random() < 0.5: x, y, m = x[:, :, ::-1], y[:, :, ::-1], m[:, :, ::-1]
        y = np.stack([(y >= 20) & (y < 255), (y >= 35) & (y < 255)], -1).astype(np.float32)
        p, st, l = step(p, st, x, y, m); ls.append(l)
        if n % 200 == 199: print(n + 1, est, f"loss {float(np.mean(ls[-200:])):.4f}", f"{time.time() - t0:.0f}s", flush=True); pickle.dump(jax.tree.map(np.asarray, p), open(out, "wb"))
    pickle.dump(jax.tree.map(np.asarray, p), open(out, "wb"))

if __name__ == "__main__": main(sys.argv[1], sys.argv[2], int(sys.argv[3]))
