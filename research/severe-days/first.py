"""The small first try of RULES.md: learned on 2008 to 2012, scored on 2013 and 2014. usage, in the data folder: first.py [3,5,7]"""
import datetime as dt, os, sys
import lightgbm as lgb, numpy as np
from sklearn.linear_model import LogisticRegression
from inputs import ONE, SUM, inputs
from score import D0, bss, climate, over, steps

T = dict(np.load("truth.npz"))
on, lat, lon = T["on"], T["lat"], T["lon"]
w = np.cos(np.radians(lat))
days = sorted(dt.date.fromisoformat(x.strip()) for x in open("first.txt"))
CLIM = climate(T["any"], lat, lon, range(2000, 2013))
CSIG = climate(T["sig"], lat, lon, range(2000, 2013), km=200, days=20)
logit = lambda p: np.log(p / (1 - p))


def table(lead):
    X, Y, S, C, G, D, names = None, [], [], [], [], [], None
    there = [d for d in days if os.path.exists(f"d/{d:%Y%m%d}_{lead}.npz")]
    for n, d in enumerate(there):
        f = f"d/{d:%Y%m%d}_{lead}.npz"
        x, names = inputs(np.load(f)["v"], on)
        valid = d + dt.timedelta(lead - 1)
        i, k = (valid - D0).days, valid.timetuple().tm_yday - 1
        if X is None: X = np.empty((len(there), *x.shape), "f4")
        X[n] = x; Y.append(T["any"][i]); S.append(T["sig"][i]); C.append(CLIM[k]); G.append(CSIG[k]); D.append(d)
    return X, np.array(Y, "f4"), np.array(S, "f4"), np.array(C, "f4"), np.array(G, "f4"), D, names


for lead in [int(x) for x in (sys.argv[1] if len(sys.argv) > 1 else "3,5,7").split(",")]:
    X, Y, S, C, G, D, names = table(lead)
    year = np.array([d.year for d in D])
    learn, test = year <= 2012, year >= 2013
    print(f"\nDAY {lead}: learned on {learn.sum()} runs, scored on {test.sum()}; {X.shape[2]} inputs; {100*Y[test].mean():.2f} % of the points had a report")

    def flat(sel, cols, clim):
        o = np.empty((sel.sum() * len(lat), len(cols) + 1), "f4")
        o[:, 0] = logit(clim[sel]).ravel()
        for i, c in enumerate(cols): o[:, i + 1] = X[sel, :, names.index(c)].ravel()
        return o

    P = {}
    season = lambda sel: [((np.array([(d + dt.timedelta(lead - 1)).month for d in D])[sel] % 12) // 3)]
    for target, y, clim in (("any", Y, C), ("significant", S, G)):
        W = np.tile(w, learn.sum())
        for name, cols in (("one number", ONE), ("A weighted sum", SUM)):
            a, b = flat(learn, cols, clim), flat(test, cols, clim)
            m, s = a.mean(0), a.std(0) + 1e-9
            lr = LogisticRegression(max_iter=300).fit((a - m) / s, y[learn].ravel(), sample_weight=W)
            P[target, name] = lr.predict_proba((b - m) / s)[:, 1].reshape(-1, len(lat))
            if name[0] == "A" and target == "any": print("  weights", dict(zip(["climate"] + cols, np.round(lr.coef_[0], 2).tolist())))
        def extra(sel):
            a = np.empty((sel.sum() * len(lat), len(names) + 5), "f4")
            a[:, :-4] = flat(sel, names, clim)
            a[:, -4:-2] = np.tile(np.c_[lat, lon], (sel.sum(), 1))
            q = np.array([2 * np.pi * (d + dt.timedelta(lead - 1)).timetuple().tm_yday / 366 for d, z in zip(D, sel) if z])
            a[:, -2:] = np.repeat(np.c_[np.sin(q), np.cos(q)], len(lat), 0)
            return a

        gb = lgb.LGBMClassifier(n_estimators=300, num_leaves=15, learning_rate=0.05, min_child_samples=500, verbose=-1, n_jobs=4, random_state=1).fit(extra(learn), y[learn].ravel(), sample_weight=W)
        P[target, "B trees"] = gb.predict_proba(extra(test))[:, 1].reshape(-1, len(lat))
        if target == "any":
            top = np.argsort(-gb.booster_.feature_importance("gain"))[:10]
            print("  trees go by", [(["climate"] + names + ["lat", "lon", "sin", "cos"])[i] for i in top])
    for (target, name), p in P.items():
        y, c = (Y, C) if target == "any" else (S, G)
        print(f"  {target:11} {name:15} skill against the climate {100*bss(p, c[test], y[test], w, 2)[0]:+.1f} %% (%+.1f to %+.1f)" % tuple(100 * v for v in bss(p, c[test], y[test], w, 2)[1:]), end="")
        o = over(p, y[test], w)
        print("" if o is None else f" | 15 % or more: said {100*o[0]:.0f} came true {100*o[1]:.0f} ({100*o[2]:.0f} to {100*o[3]:.0f}), {100*o[4]:.0f} % of the reports, on {o[5]} days")
    a, b, z = P["any", "A weighted sum"], P["any", "B trees"], P["any", "one number"]
    print("  B against A %+.1f %% (%+.1f to %+.1f); A against one number %+.1f %% (%+.1f to %+.1f)" % tuple(100 * v for v in (*bss(b, a, Y[test], w, 2), *bss(a, z, Y[test], w, 2))))
    for name in ("A weighted sum", "B trees"): print("  steps", name, " ".join(f"{100*s[1]:.0f}->{100*s[2]:.0f} ({s[4]} d)" for s in steps(P["any", name], Y[test], w)))
    q = season(test)[0]
    for k, n in enumerate(("winter", "spring", "summer", "fall")): print(f"  {n}: A %+.1f (%+.1f to %+.1f)  B %+.1f (%+.1f to %+.1f)" % tuple(100 * v for v in (*bss(a[q == k], C[test][q == k], Y[test][q == k], w, 2), *bss(b[q == k], C[test][q == k], Y[test][q == k], w, 2))))
    for n, r in (("West", lon < -105), ("Central", (lon >= -105) & (lon < -90)), ("East", lon >= -90)): print(f"  {n}: A %+.1f (%+.1f to %+.1f)  B %+.1f (%+.1f to %+.1f)" % tuple(100 * v for v in (*bss(a[:, r], C[test][:, r], Y[test][:, r], w[r], 2), *bss(b[:, r], C[test][:, r], Y[test][:, r], w[r], 2))))
    np.savez_compressed(f"first_{lead}.npz", days=[str(d) for d, z in zip(D, test) if z], A=a.astype("f2"), B=b.astype("f2"))
