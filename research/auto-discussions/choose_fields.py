"""Adds, one at a time, the field that helps the weighted sum most on the years it wasn't fitted on (log loss, a sample of squares)."""
import sys
from multiprocessing import Pool
from lines import *
from sklearn.metrics import log_loss

def loss(cols):
    v = 0
    for a in (0, 1):
        tr, te = G != a, G == a; m = LogisticRegression(C=.1, max_iter=60, tol=1e-3).fit(X[tr][:, cols], Y[tr], sample_weight=W[tr]); v += log_loss(Y[te], m.predict_proba(X[te][:, cols])[:, 1], sample_weight=W[te])
    return v / 2

if __name__ == "__main__":
    names = json.load(open(f"{S}/choose-x/names.json")); rs = files("choose"); [reports(y) for y in range(2021, 2025)]; land()
    import learn; learn.KEEP = .008; parts = []
    for g, ys in enumerate((("2021", "2023"), ("2022", "2024"))):
        x, y, w = sample([r for r in rs if r[1][:4] in ys], list(range(len(names))), seed=3); k = ~y | (np.random.default_rng(g).random(len(y)) < .3); w = np.where(y, 1 / .3, 1 / .008); parts.append((x[k], y[k], w[k], np.full(k.sum(), g)))
    x, Y, W, G = (np.concatenate(p) for p in zip(*parts)); d = derive(x, names); N = list(d); X = np.stack(list(d.values()), 1).astype(np.float32); X = (X - X.mean(0)) / X.std(0); W = W / W.mean()
    print(X.shape, Y.mean(), flush=True); cur = [N.index("r_uh25_s4"), N.index("l_clim")]
    with Pool(4) as pool:
        print("all", round(loss(list(range(len(N)))), 5), "start", round(loss(cur), 5), flush=True)
        while len(cur) < 26:
            c = [i for i in range(len(N)) if i not in cur]; l = pool.map(loss, [cur + [i] for i in c]); b = int(np.argmin(l)); cur.append(c[b]); print(len(cur), N[c[b]], round(l[b], 5), flush=True)
    print(json.dumps([N[i] for i in cur]))
