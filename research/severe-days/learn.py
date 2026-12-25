"""The versions of RULES.md, change 4: learned on 2000 to 2014, their chances for the runs of 2015 and 2016 in p/LEAD.npz, the fitted ones in m/.
usage, in the data folder: learn.py 2 3 4 5 6 7 (a day ahead whose file is there is left out)"""
import datetime as dt, os, sys, time
import lightgbm as lgb, numpy as np
from sklearn.linear_model import LogisticRegression
from inputs import ONE, SUM, TIMES
from load import CHOOSE, LEARN
from score import D0, climate

T = dict(np.load("truth.npz"))
lat, lon, N = T["lat"], T["lon"], len(T["lat"])
w = np.cos(np.radians(lat)).astype("f4")
logit = lambda p: np.log(p / (1 - p))
NAMES = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "names.txt")).read().split("\n")[:-1]  # in the order inputs.py gives them
ALL = ["climate", *NAMES, "lat", "lon", "sin", "cos"]
WHOLE = [i for i, n in enumerate(ALL) if n[-3:] not in tuple(" " + t for t in TIMES)]


def rows(days, lead, clim):
    """One row for each run and point, columns as in ALL."""
    a = np.empty((len(days) * N, len(ALL)), "f4")
    for n, d in enumerate(days):
        valid = d + dt.timedelta(lead - 1)
        k = valid.timetuple().tm_yday
        r = a[n * N:(n + 1) * N]
        r[:, 0] = logit(clim[k - 1])
        r[:, 1:-4] = np.load(f"x/{d:%Y%m%d}_{lead}.npy")
        r[:, -4], r[:, -3] = lat, lon
        r[:, -2], r[:, -1] = np.sin(2 * np.pi * k / 366), np.cos(2 * np.pi * k / 366)
    return a


def there(days, lead):
    return sorted(d for d in days if os.path.exists(f"x/{d:%Y%m%d}_{lead}.npy"))


if __name__ == "__main__":
    os.makedirs("p", exist_ok=True); os.makedirs("m", exist_ok=True)
    clim = climate(T["any"], lat, lon, range(2000, 2015))
    for lead in map(int, sys.argv[1:]):
        if os.path.exists(f"p/{lead}.npz"): continue
        t = time.time()
        learn, choose = there(LEARN, lead), there(CHOOSE, lead)
        y = np.concatenate([T["any"][(d - D0).days + lead - 1] for d in learn]).astype("f4")
        a, b, W = rows(learn, lead, clim), rows(choose, lead, clim), np.tile(w, len(learn))
        print(f"day {lead}: {len(learn)} runs to learn from, {len(choose)} to choose by, {100*y.mean():.2f} % with a report", flush=True)
        out = {}
        for name, cols in (("one", ONE), ("A", SUM)):
            c = [0] + [ALL.index(n) for n in cols]
            m, s = a[:, c].mean(0, dtype="f8").astype("f4"), a[:, c].std(0, dtype="f8").astype("f4") + 1e-9
            lr = LogisticRegression(max_iter=300).fit((a[:, c] - m) / s, y, sample_weight=W)
            out[name] = lr.predict_proba((b[:, c] - m) / s)[:, 1]
            np.savez(f"m/{lead}_{name}.npz", cols=[ALL[i] for i in c], mean=m, sd=s, coef=lr.coef_[0], intercept=lr.intercept_)
            print("  weights", name, dict(zip([ALL[i] for i in c], np.round(lr.coef_[0], 2).tolist())), flush=True)
        small = dict(num_leaves=15, learning_rate=0.05, min_child_samples=500)
        for name, cols, trees, how in (("Bday", WHOLE, 300, small), ("B", None, 300, small), ("Bfine", None, 800, dict(num_leaves=31, learning_rate=0.02, min_child_samples=1000))):
            x, z = (a, b) if cols is None else (a[:, cols], b[:, cols])
            g = lgb.train(dict(objective="binary", verbose=-1, num_threads=4, seed=1, **how), lgb.Dataset(x, y, weight=W, free_raw_data=True), trees)
            out[name] = g.predict(z)
            g.save_model(f"m/{lead}_{name}.txt")
            top = np.argsort(-g.feature_importance("gain"))[:8]
            print(f"  {name}: {time.time()-t:.0f} s; goes by", [(ALL if cols is None else [ALL[i] for i in cols])[i] for i in top], flush=True)
            del x, z
        out["mean"] = (out["Bfine"] + out["A"]) / 2
        near = {n: b[:, ALL.index(n)].reshape(-1, N) for n in ("near sqrt capeshear", "near srh")}
        np.savez_compressed(f"p/{lead}.npz", days=[str(d) for d in choose], capeshear=near["near sqrt capeshear"], srh=near["near srh"], **{k: v.reshape(-1, N).astype("f4") for k, v in out.items()})
        del a, b
