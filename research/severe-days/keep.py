"""Insurance against a lost machine: of every finished learning run all points with a report and 3 in 100 of the others (weight 1/0.03), each input as one of
255 steps, as the trees use them. A piece for each 150 runs or so, for the branch severe-days-data. usage, in the data folder: keep.py"""
import datetime as dt, glob, os
import numpy as np
from inputs import inputs
from load import LEADS, LEARN
from score import D0

os.makedirs("saved", exist_ok=True)
T = dict(np.load("truth.npz"))
done = {l.strip() for f in glob.glob("saved/*.txt") for l in open(f)}
ready = [d for d in LEARN if str(d) not in done and all(os.path.exists(f"x/{d:%Y%m%d}_{l}.npy") for l in LEADS)]
if not os.path.exists("saved/edges.npy"):
    some = np.concatenate([np.load(f"x/{d:%Y%m%d}_{l}.npy")[::7] for d in ready for l in LEADS]).astype("f4")
    np.save("saved/edges.npy", np.quantile(some, np.linspace(0, 1, 256)[1:-1], axis=0).astype("f4"))
E = np.load("saved/edges.npy")
rng = np.random.default_rng(len(done))
rows = {k: [] for k in ("day", "lead", "point", "any", "sig", "x")}
for d in ready:
    for l in LEADS:
        i = (d - D0).days + l - 1
        y = T["any"][i]
        p = np.flatnonzero(y | (rng.random(len(y)) < 0.03))
        x = np.load(f"x/{d:%Y%m%d}_{l}.npy")[p].astype("f4")
        assert np.isfinite(x).all(), (d, l)
        for k, v in (("day", np.full(len(p), i, "u2")), ("lead", np.full(len(p), l, "u1")), ("point", p.astype("u2")), ("any", y[p]), ("sig", T["sig"][i][p]), ("x", np.stack([np.searchsorted(E[:, j], x[:, j]) for j in range(x.shape[1])], 1).astype("u1"))): rows[k].append(v)
if ready:
    n = len(glob.glob("saved/*.npz"))
    np.savez_compressed(f"saved/{n:03d}.npz", **{k: np.concatenate(v) for k, v in rows.items()})
    open(f"saved/{n:03d}.txt", "w").write("\n".join(map(str, ready)))
    print(n, len(ready), "runs", os.path.getsize(f"saved/{n:03d}.npz") // 1000, "kB; kept so far", len(done) + len(ready), "of", len(LEARN))
