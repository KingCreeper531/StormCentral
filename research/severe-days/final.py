"""The one final count of RULES.md, change 10. Two steps, in the data folder:
  final.py freeze     fits what may be fitted on 2015 and 2016 (the correction, what the steps mean, the sum for significant storms), writes frozen.json next to
                      this file with the checksums of the models and of the code, and rehearses the count on 2015 and 2016 (flattering: fitted on them)
  final.py count      the final years. Only with an unchanged frozen.json that is committed, and only once: results/final.txt mustn't exist"""
import contextlib, datetime as dt, hashlib, io, json, os, subprocess, sys, warnings
import lightgbm as lgb, numpy as np
from sklearn.linear_model import LogisticRegression
from learn import ALL, N, WHOLE, lat, lon, rows, w
from load import CHOOSE, FINAL, LEADS
from score import D0, bss, climate, draws, over, steps

warnings.simplefilter("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
FROZEN, RESULT = f"{HERE}/frozen.json", f"{HERE}/results/final.txt"
MAIN = [3, 4, 5]
T = dict(np.load("truth.npz"))
logit = lambda p: np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6)))
expit = lambda z: 1 / (1 + np.exp(-z))
cuts = lambda l: [5, 15, 30, 45] if l < 4 else [15, 30]
sha = lambda f: hashlib.sha256(open(f, "rb").read()).hexdigest()
files = lambda version, l: {"one": [f"{l}_one.npz"], "A": [f"{l}_A.npz"], "mean": [f"{l}_A.npz", f"{l}_Bfine.txt"]}.get(version, [f"{l}_{version}.txt"])
CODE = ["final.py", "learn.py", "get.py", "load.py", "inputs.py", "score.py", "names.txt", "spc.py"]


def one_model(f, x):
    if f.endswith("npz"):
        m = np.load("m/" + f)
        c = [ALL.index(n) for n in m["cols"]]
        return expit((x[:, c] - m["mean"]) / m["sd"] @ m["coef"] + m["intercept"][0])
    return lgb.Booster(model_file="m/" + f).predict(x[:, WHOLE] if f.endswith("Bday.txt") else x)


def data(days, l, version, clim, csig):
    """Everything about one day ahead: raw chances, reports, climates, two inputs, SPC's maps."""
    days = sorted(d for d in days if os.path.exists(f"x/{d:%Y%m%d}_{l}.npy"))
    raw, cape, srh = [], [], []
    models = files(version, l)
    for part in range(0, len(days), 100):  # so that it fits in the memory
        x = rows(days[part:part + 100], l, clim)
        raw.append(np.mean([one_model(f, x) for f in models], 0).reshape(-1, N))
        cape.append(x[:, ALL.index("near sqrt capeshear")].reshape(-1, N)); srh.append(x[:, ALL.index("near srh")].reshape(-1, N))
    i = np.array([(d - D0).days for d in days])
    k = np.array([(d + dt.timedelta(l - 1)).timetuple().tm_yday - 1 for d in days])
    y = days[0].year, days[-1].year
    Z = np.load(f"spc_{y[0]}_{y[1]}.npz")
    maps = {}
    for which in ("same", "then"):
        there = {int(d): m for (d, q), m in zip(Z[which + "_key"], Z[which]) if q == l}
        maps[which] = np.array([there.get(d, np.full(N, 255, "u1")) for d in i])  # 255: no issue
    return dict(days=days, raw=np.concatenate(raw), cape=np.concatenate(cape), srh=np.concatenate(srh), y=T["any"][i + l - 1].astype("f4"), sig=T["sig"][i + l - 1].astype("f4"),
                c=clim[k], cs=csig[k], month=np.array([(d + dt.timedelta(l - 1)).month for d in days]), year=np.array([d.year for d in days]), **maps)


def fit_line(cols, y):
    x = np.stack([c.ravel() for c in cols], 1)
    m, s = x.mean(0), x.std(0)
    lr = LogisticRegression(C=1e6, max_iter=500).fit((x - m) / s, y.ravel(), sample_weight=np.tile(w, len(y)))
    b = lr.coef_[0] / s
    return [float(lr.intercept_[0] - b @ m), *map(float, b)]


line = lambda k, cols: expit(k[0] + sum(b * c for b, c in zip(k[1:], cols)))


def fit_steps(m, y, c):
    """What a map's steps mean: {step: chance}, 0: the factor of the climate where nothing is drawn. A step drawn on fewer than 3 days counts with the one below."""
    W = np.broadcast_to(w, m.shape)
    known = [int(v) for v in np.unique(m) if v and (m == v).any(1).sum() >= 3]
    out = {"0": float((y * W)[m == 0].sum() / (c * W)[m == 0].sum())}
    for v in known:
        q = m >= v if v == known[-1] else m == v
        out[str(v)] = float((y * W)[q].sum() / W[q].sum())
    return out


def use_steps(k, m, c):
    out = c * k["0"]
    for v in sorted(int(v) for v in k if v != "0"): out = np.where(m >= v, k[str(v)], out)
    return out


def cut(p, l):
    m = np.zeros(p.shape, "u1")
    for v in cuts(l): m[p >= v / 100] = v
    return m


def diff(a, b, c, y, block, level):
    """Skill of a minus skill of b, both against the climate c, in points; each an error summed over the points, one number for a day."""
    i = draws(len(c), block)
    s = (b[i].sum(1) - a[i].sum(1)) / c[i].sum(1)
    return 100 * (b.sum() - a.sum()) / c.sum(), *(100 * np.percentile(s, [50 - level / 2, 50 + level / 2]))


err = lambda p, y: ((p - y) ** 2) @ w
say = lambda t: "%+.2f (%+.2f to %+.2f)" % tuple(t)


def count(days, F, clim, csig, every, wanted):
    """The whole count. every: days from one run to the next, so that blocks are 8 days long."""
    block = 8 // every
    for l in LEADS:  # all of them first: nothing is worked out, printed or written if one has to be loaded again
        lost = 1 - sum(os.path.exists(f"x/{d:%Y%m%d}_{l}.npy") for d in days) / wanted
        if lost > 0.02: raise SystemExit(f"day {l}: {100*lost:.1f} % of the runs are missing, load again. Nothing was counted")
    D = {l: data(days, l, F["version"], clim, csig) for l in LEADS}
    verdict = {}
    P, E = {}, {}
    for l, d in D.items():
        P[l] = p = line(F["correction"][str(l)], [logit(d["raw"])])
        has = (d["same"] != 255).all(1)
        ours, spc = use_steps(F["ours"][str(l)], cut(p, l), d["c"]), use_steps(F["spc"][str(l)], np.where(d["same"] == 255, 0, d["same"]), d["c"])
        E[l] = {day: v for day, v, h in zip(d["days"], np.stack([err(ours, d["y"]), err(spc, d["y"]), err(d["c"], d["y"]), err(p, d["y"])], 1), has) if h}
        lost = 1 - len(d["days"]) / wanted
        print(f"day {l}: {len(d['days'])} runs of {wanted}, {100*lost:.1f} % missing, {(~has).sum()} without an SPC issue")
    print("\nMAIN QUESTION: days 3, 4 and 5 together, the same steps, against SPC's outlook of the same morning. Points of skill against the climate, 95 % ranges")
    both = sorted(set.intersection(*(set(E[l]) for l in MAIN)))
    e = sum(np.array([E[l][d] for d in both]) for l in MAIN)
    year = np.array([d.year for d in both])
    t = diff(e[:, 0], e[:, 1], e[:, 2], None, block, 95)
    each = {int(y): float(100 * (e[year == y, 1].sum() - e[year == y, 0].sum()) / e[year == y, 2].sum()) for y in sorted(set(year))}
    print(f"  {len(both)} runs; SPC {100*(1-e[:,1].sum()/e[:,2].sum()):+.2f}, ours {100*(1-e[:,0].sum()/e[:,2].sum()):+.2f}, ours in full {100*(1-e[:,3].sum()/e[:,2].sum()):+.2f}")
    margin = F["margin"]
    word = "BETTER than SPC's outlooks" if t[1] > 0 and min(each.values()) > 0 else "ABOUT AS GOOD as SPC's outlooks" if t[1] >= -margin else "NOT SHOWN TO BE AS GOOD as SPC's outlooks"
    print(f"  ours minus SPC {say(t)}; by year " + ", ".join(f"{y} {v:+.2f}" for y, v in each.items()) + f"; margin -{margin:.2f}\n  RESULT: {word}")
    for l, d in D.items():
        p, y, c = P[l], d["y"], d["c"]
        a = np.array([E[l][x] for x in sorted(E[l])])
        print(f"\nDAY {l}: {100*np.average(y.mean(0), weights=w):.2f} % of the points with a report")
        x = diff(a[:, 0], a[:, 1], a[:, 2], None, block, 99)
        print(f"  ours minus SPC, same steps, 99 % range {say(x)}: " + ("clearly better" if x[1] > 0 else "clearly worse" if x[2] < 0 else "no clear difference"))
        k = diff(err(p, y), err(c, y), err(c, y), None, block, 95)
        by = {int(v): float(100 * (1 - err(p, y)[d["year"] == v].sum() / err(c, y)[d["year"] == v].sum())) for v in sorted(set(d["year"]))}
        one = k[1] > 0 and min(by.values()) > 0
        print(f"  against the climate {say(k)}; by year " + ", ".join(f"{v} {s:+.2f}" for v, s in by.items()) + f": {'PASS' if one else 'FAIL'}")
        o = over(p, y, w, 0.15, block)
        two = o is not None and 0.8 <= o[1] / o[0] <= 1.25
        if o: print(f"  15 % or more: said {100*o[0]:.1f}, came true {100*o[1]:.1f} ({100*o[2]:.1f} to {100*o[3]:.1f}), {o[1]/o[0]:.2f} times as said; {100*o[4]:.0f} % of the reports, {o[5]} days: {'PASS' if two else 'FAIL'}")
        else: print("  15 % or more: never said: FAIL")
        three = True
        for s in steps(p, y, w):
            low = 0.05 <= s[0] < 0.15 and s[4] >= 20
            good = 0.75 <= s[2] / s[1] <= 1.33
            if low: three &= good
            print(f"    from {100*s[0]:.0f} %: said {100*s[1]:.1f}, came true {100*s[2]:.1f}, {s[4]} days" + (f": {'PASS' if good else 'FAIL'}" if low else ""))
        # the days on which SPC draws nothing at all, against what its empty map says: the climate times a factor
        quiet, four = (d["same"] == 0).all(1), False
        if quiet.sum() > 50:
            z = c * F["empty"][str(l)]
            q = diff(err(p, y)[quiet], err(z, y)[quiet], err(c, y)[quiet], None, block, 95)
            o = over(p[quiet], y[quiet], w, 0.15, block)
            four = q[1] > 0 and o is not None and o[5] >= 20 and 0.8 <= o[1] / o[0] <= 1.25
            print(f"  only the {quiet.sum()} days on which SPC drew no area at all: ours minus SPC's empty map {say(q)}; 15 % or more " + ("never said" if o is None else f"on {o[5]} days, said {100*o[0]:.1f}, came true {100*o[1]:.1f}") + f": {'PASS' if four else 'FAIL'}")
        print("  shown, never a reason to pass:")
        for v, n in (("same", "same morning"), ("then", "what people had at 07 UTC")):
            m = np.where(d[v] == 255, 0, d[v])
            z = err(use_steps(F["spc"][str(l)], m, c), y)
            print(f"    {n}: ours in full minus SPC, 95 % {say(diff(err(p, y), z, err(c, y), None, block, 95))}")
            for g in (15, 30):
                for name, q in (("SPC ", m >= g), ("ours", cut(p, l) >= g)):
                    o = over(q.astype("f4"), y, w, 0.5, block)
                    print(f"      {g} % or more, {name}: " + ("never" if o is None else f"{o[5]} days, {o[6]} points, {100*o[1]:.0f} % hit ({100*o[2]:.0f} to {100*o[3]:.0f}), {100*o[4]:.0f} % of the reports"))
        season = (d["month"] % 12) // 3
        for q, n in enumerate(("winter", "spring", "summer", "fall")):
            r = season == q
            print(f"    {n} against the climate {say(diff(err(p, y)[r], err(c, y)[r], err(c, y)[r], None, block, 95))}")
        none = []
        for n, r in (("West", lon < -105), ("Central", (lon >= -105) & (lon < -90)), ("East", lon >= -90)):
            f = lambda q: ((q[:, r] - y[:, r]) ** 2) @ w[r]
            z = diff(f(p), f(c), f(c), None, block, 95)
            if z[2] < 0: none.append(n)
            print(f"    {n} against the climate {say(z)}" + (": clearly worse, nothing is drawn there" if z[2] < 0 else ""))
        if str(l) in F["significant"]:
            g = line(F["significant"][str(l)], [logit(d["cs"]), logit(p), d["cape"], d["srh"]])
            z = diff(err(g, d["sig"]), err(d["cs"], d["sig"]), err(d["cs"], d["sig"]), None, block, 95)
            print(f"  significant storms, {int(d['sig'].sum())} points: against their climate {say(z)}: {'PASS' if z[1] > 0 else 'FAIL'}")
        verdict[l] = one and two and three
        spoken = "also beside SPC's areas" if not word.startswith("NOT") else "only for days on which SPC draws nothing" if four else "no"
        print(f"  DAY {l}: {'passes' if verdict[l] else 'FAILS'} on its own" + (f"; to be offered: {spoken}" if verdict[l] else "") + (f"; nothing in {', '.join(none)}" if none else ""))


def both(text_to, f, *a):
    b = io.StringIO()
    class Two:
        def write(self, s): b.write(s); sys.__stdout__.write(s)
        def flush(self): sys.__stdout__.flush()
    try:
        with contextlib.redirect_stdout(Two()): f(*a)
    except BaseException:
        print("broken off: nothing is written, the same commit may run again")
        raise
    open(text_to, "w").write(b.getvalue())


if __name__ == "__main__":
    clim, csig = climate(T["any"], lat, lon, range(2000, 2015)), climate(T["sig"], lat, lon, range(2000, 2015), km=200, days=20)
    if sys.argv[1] == "freeze":
        version = str(np.load("chosen.npz")["best"])
        sig_in = [int(v) for v in np.load("chosen.npz")["sig_in"]]
        F = dict(version=version, correction={}, ours={}, spc={}, empty={}, significant={}, models={}, code={f: sha(f"{HERE}/{f}") for f in CODE}, truth=sha("truth.npz"))
        e = np.zeros(2)
        for l in LEADS:
            d = data(CHOOSE, l, version, clim, csig)
            L = np.load(f"p/{l}.npz")
            assert [str(q) for q in d["days"]] == L["days"].tolist() and np.abs(d["raw"] - L[version]).max() <= 1e-4, f"day {l}: not the chances of learn.py"
            F["models"].update({f: sha("m/" + f) for f in files(version, l)})
            F["correction"][str(l)] = k = fit_line([logit(d["raw"])], d["y"])
            p = line(k, [logit(d["raw"])])
            has = (d["same"] != 255).all(1)
            F["ours"][str(l)] = fit_steps(cut(p, l), d["y"], d["c"])
            F["spc"][str(l)] = fit_steps(d["same"][has], d["y"][has], d["c"][has])
            nothing = (d["same"] == 0).all(1)  # days with a wholly empty map: quieter still than the points outside an area on other days
            F["empty"][str(l)] = float((d["y"][nothing] @ w).sum() / (d["c"][nothing] @ w).sum())
            if l in sig_in: F["significant"][str(l)] = fit_line([logit(d["cs"]), logit(p), d["cape"], d["srh"]], d["sig"])
            if l in MAIN: e += err(use_steps(F["spc"][str(l)], d["same"][has], d["c"][has]), d["y"][has]).sum(), err(d["c"][has], d["y"][has]).sum()
        spc = 100 * (1 - e[0] / e[1])
        F["spc_skill_3_to_5"], F["margin"] = float(spc), float(np.clip(spc / 4, 0, 2))
        json.dump(F, open(FROZEN, "w"), indent=1)
        print("version", version, "| SPC's skill on days 3 to 5 in 2015 and 2016", round(spc, 2), "| margin", round(F["margin"], 2))
        print("factor of the climate: outside an area", {l: round(k["0"], 2) for l, k in F["spc"].items()}, "| on days with an empty map", {l: round(k, 2) for l, k in F["empty"].items()})
        both(f"{HERE}/results/rehearsal.txt", count, CHOOSE, F, clim, csig, 2, len(CHOOSE))
    elif sys.argv[1] == "count":
        F = json.load(open(FROZEN))
        git = lambda *a: subprocess.run(["git", "-C", HERE, *a], capture_output=True, text=True).stdout.strip()
        assert not os.path.exists(RESULT), "it was counted already"
        assert not git("status", "--porcelain", "--", "."), "something in the folder isn't committed"
        for f, h in F["code"].items(): assert sha(f"{HERE}/{f}") == h, f"{f} was changed after freezing"
        for f, h in F["models"].items(): assert sha("m/" + f) == h, f"{f} was changed after freezing"
        assert sha("truth.npz") == F["truth"]
        print("frozen as in commit", git("rev-parse", "HEAD"))
        both(RESULT, count, FINAL, F, clim, csig, 1, len(FINAL))
