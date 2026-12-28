"""The count of PLAN.md. python3 count.py open: numbers of every gauge from 2018 to 2021, into numbers.csv, and what's shown from those years.
python3 count.py rehearse: the closed years' calculation on made-believe closed years (numbers from 2018 to 2020, judged on 2021).
python3 count.py closed: the three questions, once."""
import csv, json, os, sys
import numpy as np
import pandas as pd
from crest import lead, right

RC = os.environ["RC"]
NOTE = "   (* rivers up to 50 km2: the fastest floods may be missing, thrown out as slips)"
NAMES = ["up to 50*", "50 to 100", "100 to 250", "250 to 500", "500 to 1,000", "1,000 to 2,000"]
LEVEL = 1 - 0.05 / 3
Y2021 = 359424
FAST = 3.5
assert np.datetime64("1980-01-01T00") + np.timedelta64(Y2021, "h") == np.datetime64("2021-01-01T00")


def load(half):
    d = pd.read_parquet(f"{RC}/lags-{half}.parquet")
    d["block"] = d.crest // 120
    return d


def used(d):
    """The plan's last two conditions for a gauge, on the outline's rows of the years to build on."""
    k = d[d.known]
    g = k.groupby("gauge").lag.agg(n="size", ok="count")
    why = np.where((g.n - g.ok) > 0.3 * g.n, "crests without rain", np.where(g.ok < 6, "fewer than 6", "used"))
    none = d.gauge.nunique() - len(g)
    print("gauges:", dict(pd.Series(why).value_counts()), "rain unknown throughout:", none)
    return g.index[why == "used"]


def even_median(v, gauge):
    """Median in which every gauge weighs the same."""
    w = 1 / gauge.map(gauge.value_counts()).to_numpy(float)
    v = v.to_numpy()
    o = np.argsort(v)
    c = np.cumsum(w[o])
    return v[o][np.searchsorted(c, c[-1] / 2)]


def without_each(v):
    return np.array([np.median(np.delete(v, i)) for i in range(len(v))])


def build(d):
    """One row per gauge: its number, its size's number, how often it's right by the others, picked or not."""
    rows = []
    size = {c: even_median(q.lag, q.gauge) for c, q in d.groupby("size")}
    for s, q in d.groupby("gauge"):
        v = q.lag.to_numpy()
        ok = right(v, without_each(v)).mean()
        rows.append(dict(gauge=s, size=q["size"].iloc[0], km2=q.km2.iloc[0], n=len(v), own=np.median(v), low=np.quantile(v, 0.1), high=np.quantile(v, 0.9), loo=ok, picked=len(v) >= 8 and ok >= 0.8, by_size=size[q["size"].iloc[0]]))
    return pd.DataFrame(rows).set_index("gauge")


def basin(ids):
    """What's known of the land above each gauge, for a rule without a record."""
    A = f"{RC}/att/attributes/attributes_gageii_"
    get = lambda f, c: pd.read_csv(f"{A}{f}.csv", dtype={"STAID": str}, encoding="latin1").assign(STAID=lambda x: x.STAID.str.zfill(8)).set_index("STAID")[c].reindex(ids)
    st, land = json.load(open(f"{RC}/stages.json")), np.load(f"{RC}/land.npz")
    lat, lon = np.load(f"{RC}/axis-latitude.npy"), np.load(f"{RC}/axis-longitude.npy")
    far = []
    for s in ids:
        c = land[s]
        y, x = lat[c[:, 0].astype(int)], lon[c[:, 1].astype(int)]
        far.append(max(0.5, np.hypot(y - st[s]["lat"], (x - st[s]["lon"]) * np.cos(np.radians(st[s]["lat"]))).max() * 111.2))
    slope, dams = get("Topo", "SLOPE_PCT"), get("HydroMod_Dams", ["STOR_NOR_2009", "MAJ_NDAMS_2009"])
    x = pd.DataFrame({"area": np.log([st[s]["km2"] for s in ids]), "slope": np.log(slope.to_numpy()), "length": np.log(far), "shape": get("Bas_Morph", "BAS_COMPACTNESS").to_numpy(),
                      "built_up": get("LC06_Basin", "DEVNLCD06").to_numpy() / 100, "dams": np.log1p(dams.STOR_NOR_2009.to_numpy())}, index=ids)
    assert not x.isna().any().any()
    return x, dams.STOR_NOR_2009


def fit(X, y, w):
    X1 = np.c_[np.ones(len(X)), X]
    k = np.sqrt(w)[:, None]
    return np.linalg.lstsq(X1 * k, y * k[:, 0], rcond=None)[0]


def by_rule(X, y, w, groups, folds=10):
    """Guess for each row by a rule made without its gauge."""
    ids = np.unique(groups)
    f = dict(zip(ids, np.random.default_rng(3).permutation(len(ids)) % folds))
    f = np.array([f[g] for g in groups])
    out = np.zeros(len(y))
    for k in range(folds):
        b = fit(X[f != k], y[f != k], w[f != k])
        out[f == k] = np.c_[np.ones((f == k).sum()), X[f == k]] @ b
    return out


def drawn(ok, unit, n=20000, seed=11):
    """Range of the mean of `ok` from drawing whole units again."""
    u, k = np.unique(unit, return_inverse=True)
    s, c = np.bincount(k, ok.astype(float)), np.bincount(k)
    r = np.random.default_rng(seed)
    m = np.concatenate([s[d].sum(1) / c[d].sum(1) for d in (r.integers(0, len(u), (n // 10, len(u))) for _ in range(10))])
    return np.quantile(m, [(1 - LEVEL) / 2, (1 + LEVEL) / 2])


def both(name, ok, q):
    """The share, the lower of the two lower ends (days, gauges), the higher of the two upper ends, and the share without the biggest block."""
    ok = np.asarray(ok, float)
    a, b = drawn(ok, q.block.to_numpy()), drawn(ok, q.gauge.to_numpy())
    big = q.block.value_counts().index[0]
    left = (q.block != big).to_numpy()
    without = ok[left].mean() if left.any() else np.nan
    print(f"{name}: {100*ok.mean():.1f}  by days {100*a[0]:.1f} to {100*a[1]:.1f}, by gauges {100*b[0]:.1f} to {100*b[1]:.1f}, without the biggest block ({(~left).sum()}) {100*without:.1f}")
    return ok.mean(), min(a[0], b[0]), max(a[1], b[1]), without


def chance(f, number):
    """For each crest the share of places in its own window at which the heaviest three hours would have made `number` right."""
    out = []
    for i, b, km2, x in zip(f.crest, f.begin, f.km2, number):
        a = b - lead(km2) + 1
        out.append(right(i - (a + np.arange(i - a - 1) + 0.5), x).mean())
    return np.array(out)


def bank(f, title):
    """Hours from the heaviest rain to flood stage."""
    t = f[f.to_flood.notna()]
    print(f"to flood stage, {title}: {len(t)} floods that rose through it, of {len(f)}\n{NOTE}")
    for c in [None, *range(6)]:
        q = t if c is None else t[t["size"] == c]
        if len(q):
            print(f"   {'all' if c is None else NAMES[c]}: middle {q.to_flood.median():.1f} h, lowest tenth {q.to_flood.quantile(.1):.1f}, within 1 h {100*(q.to_flood <= 1).mean():.0f}%, before the heaviest rain's middle {100*(q.to_flood <= 0).mean():.0f}% ({len(q)})")


def extra(ok, f, title):
    """The three further tests of question 3 on one set of gauges."""
    g = f.gauge.to_numpy()
    most, big = pd.Series(g).value_counts().index[0], f.block.value_counts().index[0]
    day = f.block.to_numpy()
    out = {"every gauge weighing the same": pd.Series(ok).groupby(g).mean().mean(), f"without the gauge with most floods ({most}, {(g == most).sum()})": ok[g != most].mean(), f"without the biggest block ({(day == big).sum()})": ok[day != big].mean()}
    return {f"{title}, {k}": v for k, v in out.items()}


def judge(num, q, title, out=()):
    """The three questions on the crests `q` of gauges with a number."""
    q = q[q.gauge.isin(num.index)]
    aside, q = q[q.gauge.isin(out) & q.flood & q.lag.notna()], q[~q.gauge.isin(out)]
    over = q[q.flood]
    f = over[over.lag.notna()]
    n = num.loc[f.gauge]
    own, size = right(f.lag.to_numpy(), n.own.to_numpy()), right(f.lag.to_numpy(), n.by_size.to_numpy())
    luck = chance(f, n.own)
    dry = lambda x: f"{(x.known & x.lag.isna()).sum()} under 10 mm, {(~x.known).sum()} with rain unknown"
    print(f"\n== {title}: {len(over)} floods at {over.gauge.nunique()} gauges ({dry(over)}); {len(f)} count, at {f.gauge.nunique()} gauges, on {f.block.nunique()} blocks of days")
    a = both("1. own number right", own, f)
    print("   ->", "YES" if a[0] >= 2 / 3 and a[1] >= 0.6 else "NO" if a[2] < 0.5 else "UNDECIDED")
    print(f"   size's number right: {100*size.mean():.1f}; chance, by the place in the window: {100*luck.mean():.1f}")
    b = both("2. own minus size's", own.astype(float) - size, f)
    print("   ->", "YES" if b[0] >= 0.05 and b[1] > 0 else "NO" if b[2] <= 0.05 else "UNDECIDED")
    p = n.picked.to_numpy(bool)
    part = num.picked.mean()
    po = over[num.picked.loc[over.gauge].to_numpy(bool)]
    print(f"   picked gauges: {num.picked.sum()} of {len(num)} ({100*part:.0f}%), {len(po)} floods ({dry(po)}); {p.sum()} count, at {f.gauge[p].nunique()} gauges")
    if p.sum():
        ok = own[p]
        c = both("3. right at picked gauges", ok, f[p])
        slow = n.own.to_numpy()[p] > FAST
        tests = {f"number above {FAST} h ({slow.sum()} floods)": ok[slow].mean(), **extra(ok, f[p], "all picked"), **extra(ok[slow], f[p][slow], f"above {FAST} h")}
        for k, v in tests.items():
            print(f"   {k}: {100*v:.1f}{'' if v >= 0.75 else '  (under 3 of 4)'}")
        yes = c[0] >= 0.75 and c[1] >= 0.7
        print("   ->", "NO" if c[2] < 0.7 or part < 0.2 else "YES" if yes and all(v >= 0.75 for v in tests.values()) else "UNDECIDED")
        both(f"   number above {FAST} h", ok[slow], f[p][slow])
        print(f"   floods under 10 mm counted as wrong: {100*ok.sum()/po.known.sum():.1f}")
        x = aside[num.picked.loc[aside.gauge].to_numpy(bool)]
        if len(x):
            more = right(x.lag.to_numpy(), num.own.loc[x.gauge].to_numpy())
            print(f"   only to look at, with the {x.gauge.nunique()} gauges left out for their closed hours ({len(x)} floods): {100*np.r_[ok, more].mean():.1f}")
        both("   own minus size's at picked gauges", ok.astype(float) - size[p], f[p])
        both("   own minus chance at picked gauges", ok - luck[p], f[p])
        print(f"   chance at picked gauges {100*luck[p].mean():.1f}; with a number up to {FAST} h {100*luck[p][~slow].mean():.1f}, above {100*luck[p][slow].mean():.1f}")
    # Shown beside it.
    per = pd.Series(own).groupby(f.gauge.to_numpy()).mean()
    print(f"question 1 with every gauge weighing the same: {100*per.mean():.1f}")
    print("own / size's / chance (floods)")
    for t, g in (("size", np.array(NAMES)[f["size"]]), ("region", f.gauge.str[:2].to_numpy()), ("season", season(f.crest))):
        print(t + ":", "; ".join(f"{k} {100*own[g == k].mean():.0f}/{100*size[g == k].mean():.0f}/{100*luck[g == k].mean():.0f} ({(g == k).sum()})" for k in dict.fromkeys(sorted(g, key=list(NAMES).index if t == "size" else str))))
    print(NOTE)
    o = q[~q.flood & q.lag.notna()]
    print(f"other high waters: own {100*right(o.lag.to_numpy(), num.own.loc[o.gauge].to_numpy()).mean():.1f}, size {100*right(o.lag.to_numpy(), num.by_size.loc[o.gauge].to_numpy()).mean():.1f} ({len(o)})")
    bank(f, "all gauges")
    bank(f[p], "picked gauges")
    bank(f[p & (n.own.to_numpy() > FAST)], f"picked gauges with a number above {FAST} h")
    # Numbers dealt out within a size.
    r = np.random.default_rng(5)
    got = []
    for _ in range(200):
        x = num.own.copy()
        for c in range(6):
            i = np.flatnonzero(num["size"] == c)
            x.iloc[i] = r.permutation(num.own.to_numpy()[i])
        got.append(100 * (right(f.lag.to_numpy(), x.loc[f.gauge].to_numpy()).mean() - size.mean()))
    print(f"fake, numbers dealt out within a size: minus size's {np.mean(got):+.1f} ({np.quantile(got, .025):+.1f} to {np.quantile(got, .975):+.1f})")
    return f, own, size


def season(crest):
    m = (np.datetime64("1980-01-01T00") + crest.to_numpy().astype("timedelta64[h]")).astype("datetime64[M]").astype(int) % 12
    return np.array(["Dec-Feb", "Mar-May", "Jun-Aug", "Sep-Nov"])[(m + 1) % 12 // 3]


def storm_table(d):
    x = pd.DataFrame({"three": np.log(d.three), "long": np.log(d.long.clip(lower=1)), "before": d.low / d.floor_ft}, index=d.index)
    return x


def shown(d, num):
    """What the open years alone show."""
    print("\nsize: gauges, middle number, middle 8 of 10 gauges, one gauge's floods vary (middle 8 of 10 as a multiple of its number)")
    for c in range(6):
        n = num[num["size"] == c]
        print(f"{NAMES[c]:>15} km2: {len(n)}, {n.by_size.iloc[0]:.1f} h, {n.own.quantile(.1):.1f} to {n.own.quantile(.9):.1f} h, {(n.low/n.own).median():.2f} to {(n.high/n.own).median():.2f}; right by the others {100*n.loo.mean():.0f}, picked {n.picked.sum()}")
    print(NOTE)
    print(f"all: vary {(num.low/num.own).median():.2f} to {(num.high/num.own).median():.2f}, right by the others {100*num.loo.mean():.1f}, picked {num.picked.sum()} of {len(num)}")
    x, stor = basin(num.index)
    g = d.gauge.to_numpy()
    w = 1 / num.n.loc[g].to_numpy(float)
    y = np.log(d.lag.to_numpy())
    hit = lambda p: np.average(right(d.lag.to_numpy(), p), weights=w)
    X = x.loc[g].to_numpy()
    fl = pd.read_csv("gauges.csv", dtype={"usgs": str}).set_index("usgs").flood_stage_ft
    s = storm_table(d.assign(floor_ft=fl.loc[g].to_numpy())).to_numpy()
    print("\nwhat tells it (every gauge weighs the same, the rule made without the gauge): right how often")
    print(f"  one number for all {100*hit(np.full(len(d), even_median(d.lag, d.gauge))):.1f}; the size's number {100*hit(num.by_size.loc[g].to_numpy()):.1f}; own number by its other high waters {100*num.loo.mean():.1f}")
    names = list(x.columns)
    for t, cols, more in [("area", [0], False), ("length", [2], False), ("slope", [1], False), ("area + slope", [0, 1], False), ("area + slope + shape + length", [0, 1, 2, 3], False), ("all of the land", range(6), False), ("area + storm", [0], True), ("all + storm", range(6), True)]:
        Z = np.c_[X[:, list(cols)], s] if more else X[:, list(cols)]
        p = by_rule(Z, y, w, g)
        r2 = 1 - np.average((y - p) ** 2, weights=w) / np.average((y - np.average(y, weights=w)) ** 2, weights=w)
        print(f"  {t}: {100*hit(np.exp(p)):.1f} (explains {100*r2:.0f}% of the spread)")
    b = fit(np.c_[X, s], y, w)
    sd = np.c_[X, s].std(0)
    print("  weights, per usual difference:", {k: round(float(v), 2) for k, v in zip(names + ["rain in 3 hours", "hours of rain", "level before"], b[1:] * sd)})
    # The rule for a river without a record: all of the land, no storm. Each gauge's own guess is made without it.
    p = by_rule(X, y, w, g)
    num["by_land"] = pd.Series(np.exp(p), index=g).groupby(level=0).first()
    slow = d.gauge.map(num.picked & (num.own > FAST)).to_numpy(bool)
    pick = d.gauge.map(num.picked).to_numpy(bool)
    luck = chance(d, num.own.loc[g])
    print("\nchance by the place in the window, high waters: all", f"{100*luck.mean():.1f}; picked gauges {100*luck[pick].mean():.1f}, with a number up to {FAST} h {100*luck[pick & ~slow].mean():.1f}, above {100*luck[slow].mean():.1f}; by size", [round(100 * luck[(d['size'] == c).to_numpy()].mean()) for c in range(6)])
    print(NOTE)
    f = d[d.flood]
    bank(f, "all gauges")
    bank(f[pick[d.flood.to_numpy()]], "picked gauges")
    bank(f[slow[d.flood.to_numpy()]], f"picked gauges with a number above {FAST} h")
    many = stor.loc[num.index] > stor.loc[num.index].quantile(0.8)
    print(f"\ndams, the fifth with the most storage: right by the others {100*num.loo[many].mean():.0f}, the rest {100*num.loo[~many].mean():.0f}")
    print("from the middle of all the rain:", f"right by the others {100*np.mean([right(v, without_each(v)).mean() for v in (q.mid.to_numpy() for _, q in d.groupby('gauge'))]):.1f}")
    return num


def compare(all_, ids, num):
    """Circle for outline, and the rain of ten days before."""
    keep = all_[all_.gauge.isin(ids)]
    out = keep[keep.kind == "outline"].set_index(["gauge", "n"])
    for k in ("circle", "ten days before"):
        q = keep[(keep.kind == k) & keep.lag.notna()]
        if not len(q):
            continue
        loo = np.concatenate([right(v, without_each(v)) / len(v) for v in (g.lag.to_numpy() for _, g in q.groupby("gauge")) if len(v) >= 6])
        m = sum(len(g) >= 6 for _, g in q.groupby("gauge"))
        if k == "ten days before":
            six = [s for s, g in q.groupby("gauge") if len(g) >= 6]
            print(f"   at the same {len(six)} gauges the number from the right rain is right by the others {100*num.loo.loc[six].mean():.1f}")
        j = q.set_index(["gauge", "n"]).join(out[["lag"]], rsuffix="_out").dropna(subset=["lag_out"])
        print(f"{k}: {len(q)} with 10 mm of {(keep.kind == k).sum()}; right by the others {100*loo.sum()/m:.1f} at {m} gauges; the outline's own number right {100*right(q.lag.to_numpy(), num.own.loc[q.gauge].to_numpy()).mean():.1f}; same crest within 1 h of the outline's {100*((j.lag-j.lag_out).abs() <= 1).mean():.0f}%")


if __name__ == "__main__":
    what = sys.argv[1]
    if what == "closed":
        num = pd.read_csv("numbers.csv", dtype={"gauge": str}).set_index("gauge")
        all_ = load("closed")
        q = all_[all_.kind == "outline"]
        out = json.load(open(f"{RC}/left-out.json"))
        f, own, size = judge(num, q, "2022 to 2024", out)
        land = right(f.lag.to_numpy(), num.by_land.loc[f.gauge].to_numpy())
        both("a rule from the land alone, made without the gauge", land, f)
        both("   minus size's", land.astype(float) - size, f)
        c = all_[(all_.kind == "circle") & all_.lag.notna() & all_.flood & all_.gauge.isin(num.index) & ~all_.gauge.isin(out)]
        print(f"circle in place of the outline: own number right {100*right(c.lag.to_numpy(), num.own.loc[c.gauge].to_numpy()).mean():.1f} ({len(c)})")
    else:
        all_ = load("open")
        d = all_[all_.kind == "outline"]
        if what == "rehearse":
            a = d[d.crest < Y2021]
            a = a[a.gauge.isin(used(a)) & a.lag.notna()]
            num, q = build(a), d[d.crest >= Y2021]
            f, own, _ = judge(num, q, "rehearsal: numbers from 2018 to 2020, judged on 2021")
            print("question 1 with five-day blocks that begin 0 to 4 days later:", [tuple((100 * drawn(own.astype(float), (f.crest.to_numpy() - 24 * k) // 120)).round(1).tolist()) for k in range(5)])
        else:
            ids = used(d)
            d = d[d.gauge.isin(ids) & d.lag.notna()]
            num = shown(d, build(d))
            compare(all_, ids, num)
            num.round(2).to_csv("numbers.csv")
            print("\nnumbers.csv written:", len(num))
