"""All four answers for open or closed days. analyse.py sets PART | power | result PART"""
import json
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd

import sets as S
import stats
import whole

ROT = ["rot", "trend", "mid", "beam", "size", "age"]
LEVEL = json.load(open(f"{S.HERE}/frozen.json"))["usual_rotation_at_tornado"] if __import__("os").path.exists(f"{S.HERE}/frozen.json") else 0.012


def halves(gs, cases):
    """The storm's own half hours: the one before T against all whole ones before it. Only storms with at least one earlier."""
    out = []
    for n, (i, T, ef) in enumerate(cases):
        c = S.describe(gs[i], T)
        if c is None or not c["rot30"] >= S.STRONG:
            continue
        rows = [{"case": 1, "lead": 0} | c]
        for j in range(1, 13):
            q = S.describe(gs[i], T, shift=15 * j)
            if q:
                rows.append({"case": 0, "lead": j} | q)
        if len(rows) > 1:
            out += [r | {"set": n, "T": T, "ef": ef, "id": i} for r in rows]
    return out


def one(d):
    o, tor = S.load(d["day"])
    if not o.judged.any():
        return [], [], [], [], tor, None
    gs = S.groups(o)
    par = S.line(o)
    real, fake = S.firsts(tor, par), S.fakes(gs, tor, LEVEL, par)
    tag = {k: d[k] for k in ("day", "block", "stratum", "weight")}
    r = [[x | tag for x in f] for f in (S.risk(gs, tor, real, par), S.risk(gs, tor, fake, par), halves(gs, real), halves(gs, fake))]
    return *r, tor, whole.series(o, tor, d)


def build(part):
    ds = S.days(part)
    S.tornadoes()
    with ProcessPoolExecutor(3) as ex:
        R = list(ex.map(one, ds))
    names = ("real", "fake", "half", "halffake")
    out = {n: pd.DataFrame([x for r in R for x in r[i]]) for i, n in enumerate(names)}
    out["tor"] = pd.concat([r[4] for r in R if len(r[4])], ignore_index=True)
    out["whole"] = pd.concat([r[5] for r in R if r[5] is not None], ignore_index=True)
    out["days"] = pd.DataFrame(ds)
    pickle.dump(out, open(f"{S.HERE}/data/sets-{part}.pkl", "wb"))
    return out


def swapped(s, seed=9):
    """Fake control: within every set the jumps are dealt out again at random."""
    rng = np.random.default_rng(seed)
    s = s.copy()
    s["jump"] = s.groupby(["day", "set"]).jump.transform(lambda x: rng.permutation(x.values))
    return s


def gap(s, blocks, boots=1000, seed=3):
    """Whole days: rotation and jump together against rotation alone at the same number of marks."""
    c0 = np.ones(blocks)
    pair_on = s.start.values & (s.rot.values >= S.STRONG)

    def calc(c):
        p = whole.tally(s, pair_on, c)
        return p, None

    # Rows that can never be a mark at any useful level only cost time.
    level = whole.level_for(s, whole.tally(s, pair_on, c0)["marks"])
    sets = {"jump, any storm": s.start.values, "rotation": s.rot.values >= S.STRONG, "rotation and jump": pair_on,
            "stronger rotation, as many marks": s.rot.values >= level}
    M = {k: s.iloc[whole.marks(s, on)] for k, on in sets.items()}
    rng = np.random.default_rng(seed)
    ub = np.unique(s.block.values)
    draws = [None] + [np.bincount(rng.choice(ub, len(ub)), minlength=blocks).astype(float) for _ in range(boots)]
    T = {k: [] for k in M}
    for c in draws:
        for k, m in M.items():
            w = m.weight.values * (1 if c is None else c[m.block.values])
            hit = m.next.values <= whole.AHEAD
            T[k].append((w.sum(), (w * hit).sum()))
    out = {"level": level}
    pr = {}
    for k, v in T.items():
        v = np.array(v)
        x = 100 * v[:, 1] / v[:, 0]
        pr[k] = x
        out[k] = {"marks a day": v[0, 0], "right of 100": [x[0], *np.nanquantile(x[1:], [0.025, 0.975])], "marks counted": len(M[k]), "right counted": int((M[k].next <= whole.AHEAD).sum())}
    for a, b in (("rotation and jump", "stronger rotation, as many marks"), ("rotation and jump", "rotation")):
        d = pr[a] - pr[b]
        out[f"{a} minus {b}"] = [d[0], *np.nanquantile(d[1:], [0.025, 0.975]), float(2 * min((d[1:] <= 0).mean(), (d[1:] >= 0).mean()))]
    return out


def ratio(real, fake, covs, boots, seed=4):
    """How many times larger the real odds ratio is than the fake one, both from the same redrawn blocks."""
    P = []
    for s in (real, fake):
        s = s.sort_values(["day", "set", "case"], ascending=[True, True, False])
        k = pd.factorize(s.day.astype(str) + "/" + s.set.astype(str))[0]
        P.append((stats.prepare(s, covs), s.case.values, k, s.block.values[s.case.values == 1]))
    ub = np.unique(np.concatenate([p[3] for p in P]))
    rng = np.random.default_rng(seed)
    b0 = [stats.fit(*p[:3]) for p in P]
    B = []
    for _ in range(boots):
        c = np.bincount(rng.integers(0, len(ub), len(ub)), minlength=len(ub)).astype(float)
        try:
            v = [stats.fit(*p[:3], c[np.searchsorted(ub, p[3])], start=b)[0] for p, b in zip(P, b0)]
            B.append(v[0] - v[1])
        except np.linalg.LinAlgError:
            pass
    return [float(np.exp(x)) for x in (b0[0][0] - b0[1][0], *np.quantile(B, [0.025, 0.975]))]


def checks(real, boots):
    """Beside the main number, never instead of it."""
    c = lambda s, first="jump": stats.clogit(keep(s), [first] + ROT, boots) if len(keep(s)) else None
    top = real[real.case == 1].day.value_counts().index[0]
    case = real[real.case == 1].set_index(["day", "set"])
    by = lambda k: real[real.set_index(["day", "set"]).index.isin(case.index[k])]
    hour = (case["T"] / 3600 + case.lon / 15) % 24
    return {"without the biggest day": c(real[real.day != top]), "EF1 and stronger": c(by(case.ef >= 1)), "sun up (7 to 19 local)": c(by((hour >= 7) & (hour < 19))),
            "dark": c(by((hour < 7) | (hour >= 19))), "east of 95 W": c(by(case.lon > -95)), "west of 95 W": c(by(case.lon <= -95)),
            "at least 10 minutes ahead": c(real, "jump_early"), "without storms that grew by half": c(real, "jump_clean"), "sudden drop": c(real, "dive"),
            "ground network's jump": c(real.assign(ground=real.lja >= 2), "ground"), "size of the change (per sigma)": c(real.assign(sigma=real.sig.clip(-5, 10).fillna(0)), "sigma"),
            "flash rate (log2)": c(real.assign(lograte=np.log2(real.rate.fillna(0) + 1)), "lograte")}


def keep(s):
    """Only sets that still have a case and at least one other storm."""
    if not len(s):
        return s
    g = s.groupby(["day", "set"]).case
    return s[(g.transform("sum") == 1) & (g.transform("size") > 1)]


def result(part, boots=1000):
    D = pickle.load(open(f"{S.HERE}/data/sets-{part}.pkl", "rb"))
    r = {"days": len(D["days"]), "tornadoes": len(D["tor"]), "on a storm": int((D["tor"].id >= 0).sum())}
    c = lambda s, x: stats.clogit(s, ["jump"] + x, boots)
    r["A"] = {"beside rotation": c(D["real"], ROT), "alone": c(D["real"], []), "beside rotation and flash rate": c(D["real"], ROT + ["rate"]),
              "fake tornadoes": c(D["fake"], ROT), "dealt again": c(swapped(D["real"]), ROT)}
    r["A"]["real over fake"] = ratio(D["real"], D["fake"], ["jump"] + ROT, boots)
    r["A"]["checks"] = checks(D["real"], boots // 4)
    r["B"] = {"own half hours": c(D["half"], ROT[:-2]), "alone": c(D["half"], []), "fake tornadoes": c(D["halffake"], ROT[:-2]), "dealt again": c(swapped(D["half"]), ROT[:-2])}
    r["B"]["real over fake"] = ratio(D["half"], D["halffake"], ["jump"] + ROT[:-2], boots)
    r["C"] = gap(D["whole"], int(D["whole"].block.max()) + 1, boots)
    r["D"] = {"beside ProbTor": c(D["real"], ["probtor", "beam", "size", "age"]), "real over fake": ratio(D["real"], D["fake"], ["jump", "probtor", "beam", "size", "age"], boots)}
    return r


if __name__ == "__main__":
    if sys.argv[1] == "sets":
        d = build(sys.argv[2])
        print({k: (len(v), v[["day", "set"]].drop_duplicates().shape[0] if "set" in v else None) for k, v in d.items()})
    if sys.argv[1] == "power":
        d = pickle.load(open(f"{S.HERE}/data/sets-open.pkl", "rb"))["real"]
        stats.madeup(d.drop(columns=["jump", "sig", "lja", "rate", "ratemax"]), int(sys.argv[2]), int(sys.argv[3]))
    if sys.argv[1] == "result":
        print(json.dumps(result(sys.argv[2]), indent=1, default=lambda x: float(x)))
