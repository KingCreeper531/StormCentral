"""
Warnings at night (PLAN.md). The ranges of the three numbers are 98.3% (three questions), those of plain shares 95%.   python count.py <folder> first|second   (the second half is opened once)
"""
import contextlib
import datetime as dt
import io
import os
import sys

import numpy as np
import pandas as pd

PARTS, DRAWS = ["day", "evening", "late", "after"], 2000
NAMES = dict(day="day", evening="evening", late="late evening", after="after midnight")
HELD = ["strength", "region", "season", "distance", "time"]


def prepare(a):
    a = a.reset_index(drop=True).copy()
    a["strength"] = a.ef.clip(0, 3).astype(int)
    a["region"] = np.searchsorted([-100, -92, -85], a.lon)
    m = a.day.str[5:7].astype(int)
    a["season"] = (m % 12) // 3
    a["distance"] = np.searchsorted([50, 100], a.km)
    y = a.day.str[:4].astype(int)
    a["time"] = np.searchsorted([2011.5, 2018.5], y)
    d = a.day.map({x: (dt.date.fromisoformat(x).toordinal() - 719163) // 5 for x in a.day.unique()}).to_numpy()
    a["block"] = np.unique(d, return_inverse=True)[1]
    a["night"] = a.part.isin(["late", "after"])
    o = a.sort_values("t", kind="stable")
    f = {}
    for _, g in o.groupby("day"):
        la, lo = g.lat.to_numpy(), g.lon.to_numpy()
        for k, i in enumerate(g.index):  # none earlier that day within 300 km
            f[i] = not (np.hypot((la[:k] - la[k]) * 111.2, (lo[:k] - lo[k]) * 111.2 * np.cos(np.radians(la[k]))) <= 300).any()
    a["first_of_day"] = pd.Series(f)
    a["before"] = a.lead >= 60
    for k in (5, 15):
        a[f"min{k}"] = a.lead >= k * 60
    a["min5_2km"], a["min5_join"], a["min5_off"] = a.lead2 >= 300, a.lead_join >= 300, a.lead_off >= 300
    a["killed"] = a.deaths > 0
    a["too_late"] = ~a.before & ((a.lead == 0) | (a.late <= np.maximum(600, 0)))
    a["none"] = ~a.before & ~a.too_late
    return a


def draws(n, seed=1):
    r = np.random.default_rng(seed)
    return np.stack([np.bincount(r.integers(0, n, n), minlength=n) for _ in range(DRAWS)]).astype(float)


def design(a, held):
    x = [np.ones(len(a)), a.night.to_numpy(float), (a.part == "evening").to_numpy(float)]
    for h in held:
        v = a[h].to_numpy()
        x += [(v == u).astype(float) for u in np.unique(v)[1:]]
    return np.column_stack(x)


def fit(X, y, w, b=None, ridge=0.1):
    """Logistic regression with weights; a small ridge (not on the constant) keeps rare groups finite."""
    b = np.zeros(X.shape[1]) if b is None else b.copy()
    P = np.eye(X.shape[1]) * ridge
    P[0, 0] = 0
    for _ in range(30):
        p = 1 / (1 + np.exp(-np.clip(X @ b, -30, 30)))
        step = np.linalg.solve((X.T * (w * p * (1 - p) + 1e-9)) @ X + P, X.T @ (w * (y - p)) - P @ b)
        b += step
        if np.abs(step).max() < 1e-6:
            break
    return b


def equal(a, what, W, held=HELD, ratio=False, many=True):
    """Night's own tornadoes: their share, and what they'd have by day. The difference in points, or the ratio."""
    X, y, n = design(a, held), a[what].to_numpy(float), a.night.to_numpy()
    D = X[n].copy()
    D[:, 1] = 0
    block = a.block.to_numpy()

    def number(w, b0=None):
        b = fit(X, y, w, b0)
        p1, p0 = [np.average(1 / (1 + np.exp(-Z @ b)), weights=w[n]) for Z in (X[n], D)]
        return b, 100 * p1, 100 * p0
    b, p1, p0 = number(np.ones(len(a)))
    f = (lambda u, v: u / v) if ratio else (lambda u, v: u - v)
    if not many:
        return f(p1, p0)
    r = np.array([f(*number(w[block], b)[1:]) for w in W])
    zero = 1 if ratio else 0
    pv = min(1, 2 * min((r <= zero).mean(), (r >= zero).mean()) + 1 / DRAWS)
    return dict(night=p1, by_day=p0, number=f(p1, p0), low=np.percentile(r, 100 / 120), high=np.percentile(r, 100 - 100 / 120), p=pv, n=int(n.sum()), days=a.day[n].nunique(), draws=r)


def matched(a, what, W, ratio=False):
    """Without a model: day and night within each group that has both, weighted by the night's tornadoes."""
    c = a.groupby(["strength", "region", "season", "distance"]).ngroup().to_numpy()
    m, y, bl, n = c.max() + 1, a[what].to_numpy(float), a.block.to_numpy(), a.night.to_numpy()
    d = (a.part == "day").to_numpy()

    def one(w):
        s = [np.bincount(c, w * k * v, m) for k in (n, d) for v in (np.ones(len(a)), y)]
        ok = (s[0] > 0) & (s[2] > 0)
        u, v = np.average(s[1][ok] / s[0][ok], weights=s[0][ok]), np.average(s[3][ok] / s[2][ok], weights=s[0][ok])
        return (u / v if v else np.nan) if ratio else 100 * (u - v), s[0][ok].sum()
    x, k = one(np.ones(len(a)))
    r = [one(w[bl])[0] for w in W]
    return x, f"{x:+.2f} [{np.nanpercentile(r, 2.5):+.2f} to {np.nanpercentile(r, 97.5):+.2f}] ({int(k)} of {int(n.sum())} night tornadoes have a partner group)"


def share(a, what, W):
    of, yes = np.bincount(a.block, minlength=W.shape[1]), np.bincount(a.block, a[what].to_numpy(float), W.shape[1])
    d = W @ of
    r = 100 * (W @ yes)[d > 0] / d[d > 0]
    return f"{100 * a[what].mean():5.1f} [{np.percentile(r, 2.5):4.1f}-{np.percentile(r, 97.5):4.1f}]"


tell = lambda x, u="points": f"night {x['night']:.1f}, the same by day {x['by_day']:.1f}: {x['number']:+.2f} {u} [{x['low']:+.2f} to {x['high']:+.2f}], p {x['p']:.4f}, {x['n']} tornadoes on {x['days']} days"


def run(a):
    a = prepare(a)
    W = draws(a.block.max() + 1)
    print(f"{len(a):,} tornadoes on {a.day.nunique()} days; warned before {100 * a.before.mean():.1f} of 100")
    print(f"\n{'':16s}{'number':>7s}{'days':>6s}  {'warned before':^18s}{'5 MIN OR MORE':^18s}{'15 or more':^18s}{'too late':^18s}{'none':^18s}{'middle':>7s} {'<5 of warned':>12s}")
    for p in PARTS + ["night"]:
        q = a[a.night] if p == "night" else a[a.part == p]
        w = q[q.before]
        print(f"{NAMES.get(p, 'NIGHT'):16s}{len(q):7d}{q.day.nunique():6d}  " + "".join(f"{share(q, k, W):18s}" for k in ("before", "min5", "min15", "too_late", "none")) + f"{w.lead.median() / 60:7.0f} {100 * (w.lead < 300).mean():11.1f}")
    out = {}
    print("\nHELD EQUAL")
    out[1] = equal(a, "min5", W)
    print("1. 5 minutes or more:", tell(out[1]))
    r = a[a.km.between(10, 150)]
    s = r[r.alive.astype(bool)]
    out["2a"], out["2b"] = equal(r, "noticed", W), equal(s, "noticed", W)
    print("2a. radar's list noticed it, a silent radar counts as missed:", tell(out["2a"]))
    print("2b. the same, a silent radar left out:", tell(out["2b"]))
    print("   silent radar, of 100:", {NAMES[p]: round(100 * (~r.alive.astype(bool))[r.part == p].mean(), 1) for p in PARTS})
    out[3] = equal(a, "killed", W, ratio=True)
    print("3. killed somebody:", tell(out[3], "times"))
    top = a[a.night].day.value_counts().index[0]
    for k, q, what, ratio in ((1, a, "min5", False), ("2a", r, "noticed", False), ("2b", s, "noticed", False), (3, a, "killed", True)):
        out[k]["matched"], w = matched(q, what, W[:500], ratio)
        out[k]["without"] = equal(q[q.day != top], what, None, ratio=ratio, many=False)
        print(f"  {k}: without a model {w}; without the biggest night {top} {out[k]['without']:+.2f}")
    print("\nBeside it")
    for n, k in (("warned before at all", "before"), ("15 minutes or more", "min15"), ("2 km of tolerance", "min5_2km"), ("warnings in a row joined", "min5_join"), ("times off by up to 5 minutes", "min5_off")):
        print(f"  1, {n}:", tell(equal(a, k, W[:500])))
    print("  1, also first of the day:", tell(equal(a, "min5", W[:500], HELD + ["first_of_day"])))
    print("  1, warned ones only, 5 or more:", tell(equal(a[a.before], "min5", W[:500])))
    print("  1, only those radar's list noticed:", tell(equal(s[s.noticed.astype(bool)], "min5", W[:500])), "; not noticed:", tell(equal(s[~s.noticed.astype(bool)], "min5", W[:500])))
    two = {p: equal(a[~a.night | (a.part == p)], "min5", W) for p in ("late", "after")}
    for p, x in two.items():
        print(f"  1, {NAMES[p]} only (all draws):", tell(x))
    r = two["after"]["draws"] - two["late"]["draws"]
    print(f"  1, after midnight less late evening: {two['after']['number'] - two['late']['number']:+.2f} points [{np.percentile(r, 100 / 120):+.2f} to {np.percentile(r, 100 - 100 / 120):+.2f}]")
    d, m = a[a.part == "day"], a[a.night]
    k = [(W @ np.bincount(q.block, minlength=W.shape[1]), W @ np.bincount(q.block, q.killed.astype(float), W.shape[1])) for q in (m, d)]
    r = (k[0][1] / k[0][0]) / (k[1][1] / k[1][0])
    print(f"  3, plain, nothing held equal: {m.killed.mean() / d.killed.mean():.2f} times [{np.percentile(r, 100 / 120):.2f} to {np.percentile(r, 100 - 100 / 120):.2f}]")
    print("  2, tornado mark only:", tell(equal(s, "tvs", W[:500])))
    for sign, word in ((1, "early"), (-1, "late")):
        for k in range(1, 31):  # night's touchdowns were really k minutes later (or earlier) than written
            lead = np.where(a.lead.notna(), a.lead + sign * k * 60, np.where((sign > 0) & (a.late <= k * 60), k * 60 - a.late, np.nan))
            d = equal(a.assign(z=np.where(a.night, lead, a.lead) >= 300), "z", None, many=False)
            if d * out[1]["number"] <= 0:
                break
        print(f"  1, if all of night's times were written {k} min too {word}: {d:+.1f}")
    if "e" in s:
        b = [equal(s, k, W[:200]) for k in "ewns"]
        print(f"  2, the same 40 km beside the tornado (four directions, mean): night {np.mean([x['night'] for x in b]):.1f}, the same by day {np.mean([x['by_day'] for x in b]):.1f}; differences", [round(float(x["number"]), 1) for x in b])
    r = np.random.default_rng(5)
    g = [i for i in a.groupby(HELD).indices.values()]
    f = []
    for _ in range(200):
        x = a.part.to_numpy().copy()
        for i in g:
            x[i] = x[r.permutation(i)]
        z = a.assign(part=x, night=np.isin(x, ["late", "after"]))
        f.append(equal(z, "min5", None, many=False))
    print(f"  FAKE, parts of the day dealt out within the groups: {np.mean(f):+.2f} [{np.percentile(f, 2.5):+.2f} to {np.percentile(f, 97.5):+.2f}]")
    print("\n5 MINUTES OR MORE, day and night, by group")
    for h, names in (("strength", ["EF0, unknown", "EF1", "EF2", "EF3 and more"]), ("region", ["west of 100", "100 to 92", "92 to 85", "east of 85"]), ("season", ["Dec-Feb", "Mar-May", "Jun-Aug", "Sep-Nov"]), ("distance", ["under 50 km", "50 to 100", "over 100"]), ("time", ["before 2012", "2012 to 2018", "2019 and later"])):
        for i, n in enumerate(names):
            d, m = a[(a[h] == i) & (a.part == "day")], a[(a[h] == i) & a.night]
            print(f"  {n:16s} day {len(d):5d} {share(d, 'min5', W) if len(d) > 20 else '':18s}  night {len(m):5d} {share(m, 'min5', W) if len(m) > 20 else ''}")
    print("\nNOTICED by radar's list, and deaths")
    worst = a.groupby("day").deaths.sum().idxmax()
    for p in PARTS + ["night"]:
        q, z = (a[a.night], s[s.night]) if p == "night" else (a[a.part == p], s[s.part == p])
        e = q[q.day != worst]
        print(f"  {NAMES.get(p, 'NIGHT'):16s} noticed {share(z, 'noticed', W)}, tornado mark {share(z, 'tvs', W)}; killed somebody {share(q, 'killed', W)}, deaths {int(q.deaths.sum())}, per 100 tornadoes {100 * q.deaths.mean():.1f}, without {worst} {100 * e.deaths.mean():.1f}; EF2 and more: killed {100 * q[q.ef >= 2].killed.mean():.1f} of 100")
    k = a[a.killed]
    print("  of the deadly ones, 5 minutes or more: day", f"{100 * k[k.part == 'day'].min5.mean():.0f} of 100 ({(k.part == 'day').sum()})", "night", f"{100 * k[k.night].min5.mean():.0f} of 100 ({k.night.sum()})")
    return out


def answer(x, y, ratio):
    """x: the closed half, y: the first."""
    zero = 1 if ratio else 0
    bad = (lambda v: v > 1) if ratio else (lambda v: v < 0)
    good = (lambda v: v < 1) if ratio else (lambda v: v > 0)
    big = (lambda v: v >= 1.25 or v <= 0.8) if ratio else (lambda v: abs(v) >= 3)
    for side, word in ((bad, "yes, worse at night"), (good, "better at night")):
        if side(x["low"]) and side(x["high"]) and big(x["number"]) and all(side(v) for v in (y["number"], x["matched"], x["without"])):
            return word
    lo, hi = (0.8, 1.25) if ratio else (-5, 5)
    return "no difference worth telling" if lo < x["low"] and x["high"] < hi else "undecided"


def verdict(one, two):
    print("\nTHE ANSWERS (closed half, 98.3% ranges)")
    w = {k: answer(two[k], one[k], k == 3) for k in (1, "2a", "2b", 3)}
    w2 = w["2a"] if w["2a"] == w["2b"] else "undecided"
    for k, x in ((1, two[1]), ("2a", two["2a"]), ("2b", two["2b"]), (3, two[3])):
        y = one[k]
        print(f"  {k}: {w[k]}; {x['number']:+.2f} [{x['low']:+.2f} to {x['high']:+.2f}]; first half {y['number']:+.2f} [{y['low']:+.2f} to {y['high']:+.2f}]")
    print("  question 2 together:", w2)
    return w


if __name__ == "__main__":
    folder, half = sys.argv[1:]
    if half == "second":
        assert not os.path.exists(f"{folder}/opened"), "the closed half has been opened already"
    keep = io.StringIO()  # all numbers are shown at once, at the end: a run that breaks off has shown none
    with contextlib.redirect_stdout(keep):
        out = run(pd.read_parquet(f"{folder}/tornadoes-{half}.parquet"))
    if half == "second":
        open(f"{folder}/opened", "w").write("yes")
    print(keep.getvalue())
    pd.to_pickle(out, f"{folder}/{half}.pkl")
    if half == "second":
        verdict(pd.read_pickle(f"{folder}/first.pkl"), out)
