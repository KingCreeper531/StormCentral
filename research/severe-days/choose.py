"""Which version, its corrected chances, and it against SPC, all on 2015 and 2016 (RULES.md, changes 1 to 4). Everything fitted there is learned on one
of the two years and used on the other. usage, in the data folder, after learn.py and spc.py: choose.py"""
import datetime as dt, warnings
import numpy as np
from sklearn.linear_model import LogisticRegression
from score import D0, bss, climate, draws, over, steps

warnings.simplefilter("ignore")
T = dict(np.load("truth.npz"))
lat, lon, N = T["lat"], T["lon"], len(T["lat"])
w = np.cos(np.radians(lat))
LEADS = [2, 3, 4, 5, 6, 7]
ORDER = ["one", "A", "Bday", "B", "Bfine", "mean"]  # from simple to not so simple
TEXT = dict(zip(ORDER, ("one number", "A, the weighted sum", "B, whole-day numbers", "B, as in the first try", "B, finer", "mean of B finer and A")))
BLOCK = 4  # runs, every 2nd day: 8 days
logit = lambda p: np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6)))
pc = lambda t: "%+.1f %% (%+.1f to %+.1f)" % tuple(100 * v for v in t)

CLIM, CSIG = climate(T["any"], lat, lon, range(2000, 2015)), climate(T["sig"], lat, lon, range(2000, 2015), km=200, days=20)
P, Y, G, C, Q, YEAR, DAYS = {}, {}, {}, {}, {}, {}, {}
for l in LEADS:
    P[l] = dict(np.load(f"p/{l}.npz"))
    DAYS[l] = [dt.date.fromisoformat(d) for d in P[l]["days"]]
    i = np.array([(d - D0).days + l - 1 for d in DAYS[l]])
    k = np.array([(d + dt.timedelta(l - 1)).timetuple().tm_yday - 1 for d in DAYS[l]])
    Y[l], G[l], C[l], Q[l] = T["any"][i].astype("f4"), T["sig"][i].astype("f4"), CLIM[k], CSIG[k]
    YEAR[l] = np.array([d.year for d in DAYS[l]])
years = sorted(set(YEAR[2]))


def cross(l, fit):
    """fit(rows to learn from, rows to use it on) -> chances; one year from the other."""
    out = np.empty(Y[l].shape)
    for y in years: out[YEAR[l] == y] = fit(YEAR[l] != y, YEAR[l] == y)
    return out


def line(l, cols, y):
    """A weighted sum of the columns (each run x point), crosswise."""
    def fit(a, b):
        f = lambda s: np.stack([c[s].ravel() for c in cols], 1)
        m, s = f(a).mean(0), f(a).std(0)
        lr = LogisticRegression(C=1e6, max_iter=500).fit((f(a) - m) / s, y[a].ravel(), sample_weight=np.tile(w, a.sum()))
        return lr.predict_proba((f(b) - m) / s)[:, 1].reshape(-1, N)
    return cross(l, fit)


def stepped(l, step, y, clim):
    """Chances for a map of steps (0: no area): each step as often as it came true in the other year, no area the climate times one factor. A step
    that was drawn on fewer than 3 days of the other year counts together with the one below it."""
    def fit(a, b):
        out = np.empty((b.sum(), N))
        s, t = step[a], step[b]
        W = np.broadcast_to(w, s.shape)
        out[:] = clim[b] * ((y[a] * W)[s == 0].sum() / (clim[a] * W)[s == 0].sum())
        known = [v for v in np.unique(step) if v and (s == v).any(1).sum() >= 3]
        for v in np.unique(t[t > 0]):
            lower = [u for u in known if u <= v]
            if not lower: continue  # like no area
            top = lower[-1]
            m = s >= top if top == known[-1] else s == top
            out[t == v] = (y[a] * W)[m].sum() / W[m].sum()
        return out
    return cross(l, fit)


print("THE SIX VERSIONS: skill against the climate, chances as they come")
for v in ORDER: print(f"  {TEXT[v]:24}", "  ".join(f"day {l} {pc(bss(P[l][v], C[l], Y[l], w, BLOCK))}" for l in LEADS))
common = sorted(set.intersection(*(set(DAYS[l]) for l in LEADS)))
at = {l: np.array([DAYS[l].index(d) for d in common]) for l in LEADS}
loss = {v: sum(((P[l][v] - Y[l]) ** 2 @ w)[at[l]] for l in LEADS) for v in ORDER}
ref = sum(((C[l] - Y[l]) ** 2 @ w)[at[l]] for l in LEADS)
boot = draws(len(common), BLOCK)
def gain(a, b): return 1 - a.sum() / b.sum(), *np.percentile(1 - a[boot].sum(1) / b[boot].sum(1), [5, 95])
best = ORDER[0]
print(f"days 2 to 7 together, {len(common)} runs")
for v in ORDER:
    g = gain(loss[v], loss[best])
    print(f"  {TEXT[v]:24} against the climate {pc(gain(loss[v], ref))}" + (f"; against {TEXT[best]} {pc(g)}" if v != best else ""))
    if v != best and g[1] > 0: best = v
print("CHOSEN:", TEXT[best], "(chosen and scored on the same two years: these numbers flatter, and are never the result)")

save, sig_in = {}, []
for l in LEADS:
    y, c, raw = Y[l], C[l], P[l][best]
    p = line(l, [logit(raw)], y)
    print(f"\nDAY {l}: {len(y)} runs, {100*np.average(y.mean(0), weights=w):.2f} % of the points with a report")
    print(f"  skill against the climate: as it comes {pc(bss(raw, c, y, w, BLOCK))}, corrected {pc(bss(p, c, y, w, BLOCK))}; corrected against as it comes {pc(bss(p, raw, y, w, BLOCK))}")
    for n, q in (("as it comes", raw), ("corrected", p)): print(f"  steps {n}:", " ".join(f"{100*s[1]:.0f}->{100*s[2]:.0f} ({s[4]} d)" for s in steps(q, y, w)))
    season = np.array([((d + dt.timedelta(l - 1)).month % 12) // 3 for d in DAYS[l]])
    print("  " + "; ".join(f"{n} {pc(bss(p[season == k], c[season == k], y[season == k], w, BLOCK))}" for k, n in enumerate(("winter", "spring", "summer", "fall"))))
    print("  " + "; ".join(f"{n} {pc(bss(p[:, r], c[:, r], y[:, r], w[r], BLOCK))}" for n, r in (("West", lon < -105), ("Central", (lon >= -105) & (lon < -90)), ("East", lon >= -90))))
    # against SPC
    Z = np.load("spc_2015_2016.npz")
    cut = [5, 15, 30, 45] if l < 4 else [15, 30]
    for which, text in (("same", "SPC of the same morning (decides)"), ("then", "what people had at 07 UTC")):
        there = {int(d): m for (d, k), m in zip(Z[which + "_key"], Z[which]) if k == l}
        days = [(d - D0).days for d in DAYS[l]]
        has = np.array([d in there for d in days])
        spc = np.array([there.get(d, np.zeros(N, "u1")) for d in days])
        mine = np.zeros(p.shape, "u1")
        for v in cut: mine[p >= v / 100] = v
        a, b = stepped(l, mine, y, c)[has], stepped(l, spc, y, c)[has]
        yy, cc = y[has], c[has]
        print(f"  {text}, {has.sum()} runs")
        print(f"    against the climate: SPC {pc(bss(b, cc, yy, w, BLOCK))}, ours in the same steps {pc(bss(a, cc, yy, w, BLOCK))}, ours in full {pc(bss(p[has], cc, yy, w, BLOCK))}; SPC taken literally {pc(bss(spc[has] / 100, cc, yy, w, BLOCK))}")
        # SPC as the reference: the range of ours relative to it
        x, z = bss(a, b, yy, w, BLOCK), bss(p[has], b, yy, w, BLOCK)
        word = "SPC clearly better" if x[2] < 0 else "ours clearly better" if x[1] > 0 else "no clear difference"
        print(f"    ours against SPC: same steps {pc(x)}: {word}; in full {pc(z)}")
        for v in (15, 30):
            for n, m in (("SPC ", spc[has] >= v), ("ours", mine[has] >= v)):
                o = over(m.astype("f4"), yy, w, 0.5, BLOCK)
                print(f"    {v} % or more, {n}:", "never" if o is None else f"on {o[5]} days, {o[6]} points, {100*o[1]:.0f} % hit ({100*o[2]:.0f} to {100*o[3]:.0f}), {100*o[4]:.0f} % of the reports")
    # significant ones: the one try
    g = line(l, [logit(Q[l]), logit(p), P[l]["capeshear"], P[l]["srh"]], G[l])
    t = bss(g, Q[l], G[l], w, BLOCK)
    print(f"  significant: {int(G[l].sum())} points; against their climate {pc(t)}: {'in' if t[1] > 0 else 'out'}; steps", " ".join(f"{100*s[1]:.1f}->{100*s[2]:.1f} ({s[4]} d)" for s in steps(g, G[l], w)))
    if t[1] > 0: sig_in.append(l)
    save[f"any{l}"], save[f"sig{l}"] = p.astype("f4"), g.astype("f4")
np.savez_compressed("chosen.npz", best=best, sig_in=sig_in, **save)
