"""All four answers for open or closed days. analyse.py sets PART | power | result PART"""
import json
import os
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor

os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import numpy as np
import pandas as pd

import sets as S
import stats
import whole

ROT = ["rot", "trend", "mid", "beam", "size", "age"]
LEVEL = json.load(open(f"{S.HERE}/frozen.json"))["usual_rotation_at_tornado"]


AIR = ["shear", "srh", "mlcape"]
USED = {d["day"] for d in json.load(open(f"{S.HERE}/days.json"))["days"] if d["used_before"]}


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
    w = whole.series(o, tor, d)
    return *r, tor, w[w.start | (w.rot >= S.STRONG) | (w.pt >= 3)]  # the only rows a mark can be set on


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


def alike(s):
    """Second fake: the tornado storm is taken out, and the storm of its set most like it (rotation, flash rate, size, age) stands in for it."""
    s = s.copy()
    z = pd.DataFrame({"rot30": s.rot30, "rot": s.rot, "rate": np.log2(s.rate.fillna(0) + 1), "size": np.log(s["size"] + 1), "age": s.age.clip(upper=240)})
    z = ((z - z.mean()) / z.std()).fillna(0)
    g = s.day + "/" + s.set.astype(str)
    c = z[s.case == 1].set_axis(g[s.case == 1])
    d = np.sqrt(((z.values - c.loc[g].values) ** 2).sum(1))
    d[s.case.values == 1] = np.inf
    s["far"] = d
    s = s[s.case == 0]
    s["case"] = (s.index == s.groupby(["day", "set"]).far.transform("idxmin")).astype(int)
    return keep(s)


def gap(s, days, boots=1000, seed=3):
    """Whole days: rotation and jump together against rotation alone at the same number of marks."""
    rng = np.random.default_rng(seed)
    turning = s.rot.values >= S.STRONG
    pair = s.start.values & turning
    # Fake: the same number of jumps, dealt out among the rotating storms of the same day.
    dealt = np.zeros(len(s), bool)
    for ix in s[turning].reset_index().groupby(s.day.values[turning])["index"]:
        k = np.searchsorted(s.index.values, ix[1].values)
        dealt[k] = rng.permutation(pair[k])
    M = {"jump, any storm": s.start.values, "rotation": turning, "rotation and jump": pair, "rotation and dealt jump": dealt}
    M = {k: s.iloc[whole.marks(s, on)] for k, on in M.items()}
    # Rotation comes in steps of 0.001: between two levels, the share of the lower one that gives as many marks.
    ladder = [s.iloc[whole.marks(s, s.rot.values >= x - 1e-6)] for x in np.arange(0.045, 0.0065, -0.001)]
    ub = np.unique(days.block.values)
    n = int(days.block.max()) + 1
    top = s.pt.fillna(0).values
    probtor = [s.iloc[whole.marks(s, top >= x)] for x in [90, 80, 70, 60, 50, 40, 35, 30, 25, 20, 17, 15, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3]]
    draws = [np.ones(n)] + [np.bincount(rng.choice(ub, len(ub)), minlength=n).astype(float) for _ in range(boots)]

    def two(m, c):
        w = m.weight.values * c[m.block.values]
        return w.sum(), w[m.next.values <= whole.AHEAD].sum()

    pr = {k: np.array([two(m, c) for c in draws]) for k, m in M.items()}
    for name, steps in (("stronger rotation, as many marks", ladder), ("ProbTor, as many marks", probtor)):
        v = []
        for c, (want, _) in zip(draws, pr["rotation and jump"]):
            l = np.array([(0, 0)] + [two(m, c) for m in steps])
            v.append((want, np.interp(want, l[:, 0], l[:, 1])))
        pr[name] = np.array(v)
    size = np.array([(days.weight.values * c[days.block.values]).sum() for c in draws])
    x = {k: 100 * v[:, 1] / np.maximum(v[:, 0], 1e-9) for k, v in pr.items()}
    r3 = lambda z: [z[0], *np.nanquantile(z[1:], [0.025, 0.975])]
    out = {k: {"marks a day": r3(pr[k][:, 0] / size), "right of 100": r3(x[k])} | ({"marks counted": len(M[k]), "right counted": int((M[k].next <= whole.AHEAD).sum())} if k in M else {}) for k in pr}
    for a, b in (("rotation and jump", "stronger rotation, as many marks"), ("rotation and jump", "ProbTor, as many marks"), ("rotation and jump", "rotation"), ("rotation and dealt jump", "rotation")):
        d = x[a] - x[b]
        out[f"{a} minus {b}"] = r3(d) + [float(2 * min((d[1:] <= 0).mean(), (d[1:] >= 0).mean()))]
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
    c = lambda s, first="jump": (keep(s), [first] + ROT, boots)
    case = real[real.case == 1].set_index(["day", "set"])
    by = lambda k: real[real.set_index(["day", "set"]).index.isin(case.index[k])]
    hour = (case["T"] / 3600 + case.lon / 15) % 24
    return {"EF1 and stronger": c(by(case.ef >= 1)), "sun up (7 to 19 local)": c(by((hour >= 7) & (hour < 19))),
            "dark": c(by((hour < 7) | (hour >= 19))), "east of 95 W": c(by(case.lon > -95)), "west of 95 W": c(by(case.lon <= -95)),
            "at least 10 minutes ahead": c(real, "jump_early"), "without storms that grew by half": c(real, "jump_clean"), "sudden drop": c(real, "dive"),
            "ground network's jump": c(real.assign(ground=real.lja >= 2), "ground"), "size of the change (per sigma)": c(real.assign(sigma=real.sig.clip(-5, 10).fillna(0)), "sigma"),
            "only storms within 500 km": c(real[near(real)]), "and place accounted for": (real, ["jump"] + ROT + ["lat", "lon"], boots),
            "beside rotation and surroundings, no lightning": (real, ["jump"] + ROT + AIR, boots),
            "beside rotation, surroundings and flash density": (real, ["jump"] + ROT + AIR + ["eni_dens"], boots),
            "strong rotation only": c(real[real.rot30 >= S.VERY]), "GOES-16": c(real[real.day < "2025-04-07"]), "GOES-19": c(real[real.day >= "2025-04-07"]),
            "ProbSevere 2": c(real[~real.v3]), "ProbSevere 3": c(real[real.v3]), "without days used by other tests": c(real[~real.day.isin(USED)]),
            "only storms with more than 10 flashes a minute at some time": c(real[real.ratemax > 10]),
            "flash rate (log2)": c(real.assign(lograte=np.log2(real.rate.fillna(0) + 1)), "lograte")}


def near(s):
    """Rows within 500 km of their set's tornado storm: the satellite sees them alike."""
    x, y = S.lcc(s.lat.values, s.lon.values)
    d = s.assign(x=x, y=y)
    c = d[d.case == 1].set_index(["day", "set"])[["x", "y"]]
    j = c.loc[list(zip(d.day, d.set))].values
    return np.hypot(d.x.values - j[:, 0], d.y.values - j[:, 1]) <= 500


def keep(s):
    """Only sets that still have a case and at least one other storm."""
    if not len(s):
        return s
    g = s.groupby(["day", "set"]).case
    return s[(g.transform("sum") == 1) & (g.transform("size") > 1)]


def job(x):
    f, a = x
    return f(*a) if f is not stats.clogit or len(a[0]) else None


def result(part, boots=1000):
    D = pickle.load(open(f"{S.HERE}/data/sets-{part}.pkl", "rb"))
    k = D["real"].case == 1
    r = {"jump before the tornado, of 100": 100 * D["real"].jump[k].mean(), "jump in the other rotating storms, of 100": 100 * D["real"].jump[~k].groupby([D["real"].day[~k], D["real"].set[~k]]).mean().mean(),
         "days": len(D["days"]), "tornadoes": len(D["tor"]), "on a storm": int((D["tor"].id >= 0).sum())}
    J, c = {}, lambda s, x: (stats.clogit, (s, ["jump"] + x, boots))
    top = D["tor"][D["tor"].id >= 0].day.value_counts().index[0]
    J["C", None] = gap, (D["whole"], D["days"], boots)
    J["C, without the biggest day", None] = gap, (D["whole"][D["whole"].day != top].reset_index(drop=True), D["days"][D["days"].day != top], boots)
    J["A", "beside rotation"] = c(D["real"], ROT)
    J["A", "without the biggest day"] = c(keep(D["real"][D["real"].day != top]), ROT)
    J["A", "alone"] = c(D["real"], [])
    J["A", "beside rotation and flash rate"] = c(D["real"], ROT + ["rate"])
    J["A", "fake tornadoes"] = c(D["fake"], ROT)
    J["A", "look-alikes"] = c(alike(D["real"]), ROT)
    J["A", "look-alikes, beside flash rate"] = c(alike(D["real"]), ROT + ["rate"])
    J["A", "real over look-alikes"] = ratio, (D["real"], alike(D["real"]), ["jump"] + ROT, boots)
    J["A", "real over look-alikes, beside flash rate"] = ratio, (D["real"], alike(D["real"]), ["jump"] + ROT + ["rate"], boots)
    J["A", "dealt again"] = c(swapped(D["real"]), ROT)
    J["A", "real over fake"] = ratio, (D["real"], D["fake"], ["jump"] + ROT, boots)
    J["B", "own half hours"] = c(D["half"], ROT[:-2])
    J["B", "alone"] = c(D["half"], [])
    J["B", "fake tornadoes"] = c(D["halffake"], ROT[:-2])
    J["B", "dealt again"] = c(swapped(D["half"]), ROT[:-2])
    J["B", "without the biggest day"] = c(keep(D["half"][D["half"].day != top]), ROT[:-2])
    J["B", "real over fake"] = ratio, (D["half"], D["halffake"], ["jump"] + ROT[:-2], boots)
    J["D", "beside ProbTor"] = c(D["real"], ["probtor", "beam", "size", "age"])
    J["D", "without the biggest day"] = c(keep(D["real"][D["real"].day != top]), ["probtor", "beam", "size", "age"])
    J["D", "fake tornadoes"] = c(D["fake"], ["probtor", "beam", "size", "age"])
    J["B", "beside flash rate"] = c(D["half"], ROT[:-2] + ["rate"])
    few = lambda s: keep(s[s.stratum < 3])
    J["days with fewer than 15 tornadoes", "A"] = c(few(D["real"]), ROT)
    J["days with fewer than 15 tornadoes", "B"] = c(few(D["half"]), ROT[:-2])
    J["days with fewer than 15 tornadoes", "D"] = c(few(D["real"]), ["probtor", "beam", "size", "age"])
    J["D", "real over fake"] = ratio, (D["real"], D["fake"], ["jump", "probtor", "beam", "size", "age"], boots)
    for k, a in checks(D["real"], boots // 4).items():
        J["checks of A", k] = stats.clogit, a
    with ProcessPoolExecutor(4) as ex:
        for (a, b), v in zip(J, ex.map(job, J.values())):
            if b is None:
                r[a] = v
            else:
                r.setdefault(a, {})[b] = v
            print(a, b or "", "done", file=sys.stderr, flush=True)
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
