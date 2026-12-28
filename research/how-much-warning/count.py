"""
How much warning before a tornado (RULES.md).
  python count.py <folder> overlay   lays the warnings over the points (only after the "go"): cover.pkl
  python count.py <folder> december  the test against the count of December 25, needed before along.py counts
  python count.py <folder>           all numbers of NOT-COUNTED.md
overlay and the plain call ask for a file go-abc: these questions were given up on purpose
"""
import io
import os
import sys
import zipfile

import numpy as np
import pandas as pd
import shapely

SEED, DRAWS, CAP = 20261228, 20000, 60
MAIN = 0.05 / 8
CHAIN = 1  # minutes without a warning that don't break a chain
EPOCH = pd.Timestamp("1970-01-01")


# ---------- warnings ----------

def minutes(s):
    return ((pd.to_datetime(s, format="%Y%m%d%H%M") - EPOCH).dt.total_seconds() // 60).astype(int)


def warnings(path):
    """Every shape of every tornado warning in one yearly file: event, from, to, shape."""
    import shapefile
    z = zipfile.ZipFile(path)
    n = [x[:-4] for x in z.namelist() if x.endswith(".shp")][0]
    r = shapefile.Reader(**{k: io.BytesIO(z.read(f"{n}.{k}")) for k in ("shp", "shx", "dbf")})
    rows = []
    for x in r.iterShapeRecords():
        d = x.record.as_dict()
        if d["GTYPE"] == "P" and d["PHENOM"] == "TO" and d["SIG"] == "W" and x.shape.points:
            rows.append((f"{d['WFO']}{d['ETN']}-{d['VTEC_YR']}", d["POLY_BEG"], d["POLY_END"], d["EXPIRED"], shapely.geometry.shape(x.shape.__geo_interface__)))
    w = pd.DataFrame(rows, columns=["event", "a", "b", "x", "shape"])
    w["a"], w["b"], w["x"] = minutes(w.a), minutes(w.b), minutes(w.x)
    w["b"] = np.minimum(w.b, w.x)
    w["shape"] = shapely.make_valid(w["shape"].to_numpy())
    return w[w.b > w.a].reset_index(drop=True)


def runs(a, b, gap):
    """Spans in time order that touch (or leave at most `gap` minutes) become one."""
    out = []
    for i in np.lexsort((b, a)):
        if out and a[i] <= out[-1][1] + gap:
            out[-1][1] = max(out[-1][1], b[i])
        else:
            out.append([a[i], b[i]])
    return out


def cover(p, w, wide=0.0, hours=5):
    """For each point the spans it was under warning near its time. chain: any warnings in a row; single: one warning's own spans.
    Columns: point, from, to."""
    g = w["shape"].to_numpy()
    q = shapely.points(p.lon.to_numpy(), p.lat.to_numpy())
    if wide:  # degrees, close enough for a check: a mile north-south, more east-west
        k = np.cos(np.radians(p.lat.to_numpy()))
        q = shapely.polygons(np.stack([np.column_stack([p.lon + wide / 111.195 * np.cos(f) / k, p.lat + wide / 111.195 * np.sin(f)]) for f in np.linspace(0, 2 * np.pi, 17)[:16]], axis=1))
    i, j = shapely.STRtree(g).query(q, predicate="intersects")
    t, a, b, e = p.t.to_numpy()[i], w.a.to_numpy()[j], w.b.to_numpy()[j], w.event.to_numpy()[j]
    near = (a <= t + hours * 60) & (b >= t - hours * 60)
    d = pd.DataFrame(dict(point=p.index.to_numpy()[i], event=e, a=a, b=b))[near]
    single = [(k[0], *s, k[1]) for k, x in d.groupby(["point", "event"], sort=False) for s in runs(x.a.to_numpy(), x.b.to_numpy(), 0)]
    single = pd.DataFrame(single, columns=["point", "a", "b", "event"])
    chain = [(k, *s) for k, x in single.groupby("point", sort=False) for s in runs(x.a.to_numpy(), x.b.to_numpy(), CHAIN)]
    return dict(single=single, chain=pd.DataFrame(chain, columns=["point", "a", "b"]))


def lead(c, t, n=None):
    """Minutes under warning when the tornado comes at t (one per point): -1 = not warned. The earliest counts if several are on."""
    n = len(t) if n is None else n
    out = np.full(n, -1)
    k = c.point.to_numpy(int)
    on = (c.a.to_numpy() <= t[k] - 1) & (c.b.to_numpy() >= t[k])
    np.maximum.at(out, k[on], (t[k] - c.a.to_numpy())[on])
    return out


def late(c, t):
    """Points whose warning comes in the tornado's minute or up to 10 minutes after."""
    k = c.point.to_numpy(int)
    out = np.zeros(len(t), bool)
    out[k[(c.a.to_numpy() >= t[k]) & (c.a.to_numpy() <= t[k] + 10)]] = True
    return out


# ---------- one number for each tornado ----------

OUT = ["under5", "minutes", "none"]


def tornado(p, l, n, start=None):
    """Average over the points of each tornado (or only its start point)."""
    if start is not None:
        l = l[start]
        return pd.DataFrame(dict(under5=100.0 * (l < 5), minutes=np.clip(l, 0, CAP).astype(float), none=100.0 * (l < 0)))
    k = p.tor.to_numpy()
    m = np.bincount(k, minlength=n)
    f = lambda v: np.bincount(k, v, n) / m
    return pd.DataFrame(dict(under5=f(100.0 * (l < 5)), minutes=f(np.clip(l, 0, CAP).astype(float)), none=f(100.0 * (l < 0))))


# ---------- same strength, ranges ----------

def draws(block, year=None, n=None, seed=SEED):
    """Five-day blocks drawn again with replacement, within each year when years are compared."""
    n = n or DRAWS
    u, k = np.unique(block, return_inverse=True)
    r = np.random.default_rng(seed)
    W = np.zeros((n, len(u)), np.float32)
    parts = [np.arange(len(u))] if year is None else [np.flatnonzero(u // 1000 == y) for y in np.unique(u // 1000)]
    for ix in parts:
        W[:, ix] = r.multinomial(len(ix), np.full(len(ix), 1 / len(ix)), size=n)
    return W, k


def held(y, cell, mask, share, W=None, k=None):
    """Mean in each cell, averaged with fixed shares. An empty cell drops out and the shares of the others grow. First entry: the count itself."""
    c, m = len(share), np.asarray(mask)
    nb = 1 if W is None else W.shape[1]
    kk = np.zeros(len(y), int) if W is None else k
    ix = (kk * c + cell)[m]
    N, S = np.bincount(ix, minlength=nb * c).reshape(nb, c), np.bincount(ix, np.asarray(y, float)[m], nb * c).reshape(nb, c)
    N, S = [np.vstack([v.sum(0)] + ([] if W is None else [W @ v.astype(np.float32)])) for v in (N, S)]
    with np.errstate(invalid="ignore", divide="ignore"):
        q, s = np.where(N > 0, S / N, 0), np.where(N > 0, share, 0)
    return (q * s).sum(1) / s.sum(1)


def slope(v, x):
    """Straight line through yearly values, all years alike, change over ten years. v: draws x years"""
    x = np.asarray(x, float) - np.mean(x)
    return 10 * (v @ x) / (x @ x)


def number(t, y, what, W=None, k=None, share=None, C=None):
    """The four comparisons. A: night - day, B: 60 miles and more - under 30, C1: 2012-2022 - 2008-2011 (years alike), C2: ten years' change within 2012-2022."""
    cell = t.strength.to_numpy()
    share = SHARE(t) if share is None else share
    g = lambda m: held(y, cell, m, share, W, k)
    if what == "A":
        return g(t.light == "night") - g(t.light == "day")
    if what == "B":
        return g(t.ring >= 2) - g(t.ring == 0)
    v = np.column_stack([g(t.year == n) for n in range(2008, 2023)])
    return v[:, 4:].mean(1) - v[:, :4].mean(1) if what == "C1" else slope(v[:, 4:], range(2012, 2023))


def SHARE(t):
    return np.bincount(t.strength, minlength=4) / len(t)


def yearly(t, y, what, level=MAIN):
    """The range when whole years are the unit: C1 Welch's, C2 the straight line's, both from the 15 yearly values."""
    from scipy import stats
    v = np.array([held(y, t.strength.to_numpy(), t.year == n, SHARE(t))[0] for n in range(2008, 2023)])
    a, b = v[:4], v[4:]
    if what == "C1":
        d, sa, sb = b.mean() - a.mean(), a.var(ddof=1) / 4, b.var(ddof=1) / 11
        se, df = np.sqrt(sa + sb), (sa + sb) ** 2 / (sa ** 2 / 3 + sb ** 2 / 10 + 1e-12)
    else:
        x = np.arange(11) - 5.0
        d = 10 * b @ x / (x @ x)
        res = b - b.mean() - d / 10 * x
        se, df = 10 * np.sqrt(res @ res / 9 / (x @ x)), 9
    h = stats.t.ppf(1 - level / 2, df) * se
    return d - h, d + h, v


def span(x, level):
    return tuple(np.percentile(x[1:], [50 * level, 100 - 50 * level]))


def adjusted(t, y, what):
    """Held equal as well: strength, region, season, ring or light, period. A linear regression, the coefficient of the compared group."""
    if what == "A":
        m, g, more = t.light != "twilight", t.light == "night", ["strength", "region", "season", "ring", "year"]
    elif what == "B":
        m, g, more = t.ring != 1, t.ring >= 2, ["strength", "region", "season", "light", "year"]
    else:
        m = t.year >= (2008 if what == "C1" else 2012)
        g, more = (t.year >= 2012) if what == "C1" else (t.year - 2017) / 10, ["strength", "region", "season", "ring", "light"]
    q = t[m]
    X = [np.ones(len(q)), np.asarray(g, float)[m]]
    for h in more:
        X += [(q[h] == u).to_numpy(float) for u in sorted(q[h].unique())[1:]]
    return np.linalg.lstsq(np.column_stack(X), np.asarray(y, float)[m], rcond=None)[0][1]


def weight_shift(t, what):
    """Whose times are moved in 'how wrong would one group's times have to be': 1 = fully. C2: growing from 0 in 2012 to 1 in 2022."""
    return {"A": (t.light == "night"), "B": (t.ring >= 2), "C1": (t.year >= 2012), "C2": np.clip((t.year - 2012) / 10, 0, 1)}[what].to_numpy(float) if what != "C2" else np.clip((t.year.to_numpy() - 2012) / 10, 0, 1)


def vanish(t, p, c, out, what, most=30):
    """By how many minutes one group's times would have to be wrong, all one way, for the difference to be gone. + = really later than written."""
    w = weight_shift(t, what)[p.tor.to_numpy()]
    f = lambda k: number(t, tornado(p, lead(c, np.floor(p.t.to_numpy() + k * w + 0.5).astype(int)), len(t))[out], what)[0]
    first = f(0)
    for k in range(1, most + 1):
        for s in (k, -k):
            if f(s) * first <= 0:
                return s
    return None


def hours(t, p, c):
    """Wrong by whole hours: of the wholly unwarned tornadoes, how many would be warned on half their way if moved by an hour or two.
    What fits by chance is taken from the moves 30 minutes nearer and farther. Farther alone gives the most, both together the least. Corrected for the blur."""
    n, k = len(t), p.tor.to_numpy()
    on = lambda s: np.bincount(k, lead(c, p.t.to_numpy() + s) >= 0, n) / np.bincount(k, minlength=n)
    base = on(0)
    no, yes = base == 0, base >= 0.5
    f = {s: on(s) >= 0.5 for s in range(-180, 181, 10)}
    blur = {s: f[s][yes].mean() for s in (-30, 30)}
    return dict(curve={s: round(float(100 * f[s][no].mean()), 1) for s in f}, unwarned=no, fits=f, blur=(blur[-30] + blur[30]) / 2)


def surplus(h, s, m=None):
    """(least, most) of 100 wholly unwarned tornadoes (in group m) that are really s minutes later than written"""
    no = h["unwarned"] if m is None else h["unwarned"] & m
    far, near = (h["fits"][s + g * (1 if s > 0 else -1)][no].mean() for g in (30, -30))
    return tuple(round(float(100 * (h["fits"][s][no].mean() - x) / (1 - h["blur"])), 1) for x in ((far + near) / 2, far))


def verdict(x, lo, hi, checks, years=None, worth=5.0):
    """checks: {name: value} that must have the same sign and at least half the size."""
    a, b = (lo, hi) if years is None else (min(lo, years[0]), max(hi, years[1]))
    if a > -worth and b < worth and not (lo > 0 or hi < 0):
        return "no difference worth noting"
    clear = (lo > 0 or hi < 0) and (years is None or years[0] > 0 or years[1] < 0)
    fail = [n for n, v in checks.items() if not (v * x > 0 and abs(v) >= abs(x) / 2)]
    return ("clear" if abs(x) >= worth else "small") if clear and not fail else "can't tell" + (f" (fails: {', '.join(fail)})" if clear else "")


# ---------- the count of December 25, repeated ----------

DECEMBER = {("2008 to 2011", "first", "day"): 52.0, ("2008 to 2011", "second", "day"): 53.2, ("2008 to 2011", "first", "night"): 53.9, ("2008 to 2011", "second", "night"): 54.0,
            ("2012 to 2018", "first", "day"): 35.3, ("2012 to 2018", "second", "day"): 38.9, ("2012 to 2018", "first", "night"): 35.9, ("2012 to 2018", "second", "night"): 40.6}
TOGETHER = {"2008 to 2011": 53.0, "2012 to 2018": 37.9}


def old(t, l, days, say=print):
    """December's groups again: 5 minutes or more at the start point, one warning's own minutes, night from 2 hours after sunset to sunrise.
    l: minutes at each tornado's start. days: {half: list of days}. True if each group is within 2 points and each period within 1."""
    from tornadoes import sun
    up = lambda s: sun(t.lat, t.lon, t.b + s) > -0.833
    part = np.select([up(0) & up(120), up(0) | up(-120)], ["day", "evening"], "night")
    name = (EPOCH + pd.to_timedelta(t.day, unit="D")).dt.strftime("%Y-%m-%d")
    fine, both = True, {k: [] for k in TOGETHER}
    for (years, half, q), x in DECEMBER.items():
        m = (name.isin(days[half]) & t.year.between(int(years[:4]), int(years[-4:])) & (part == q)).to_numpy()
        v = 100 * (l[m] >= 5).mean() if m.any() else np.nan
        both[years].append(l[m] >= 5)
        ok = abs(v - x) <= 2
        fine &= bool(ok)
        say(f"{years}, {half} half, {q}: {m.sum()} tornadoes, {v:.1f}, December {x}{'' if ok else '  <- TOO FAR'}")
    for years, x in TOGETHER.items():
        v = 100 * np.concatenate(both[years]).mean()
        fine &= bool(abs(v - x) <= 1)
        say(f"{years} together: {v:.1f}, December {x}{'' if abs(v - x) <= 1 else '  <- TOO FAR'}")
    say("PASSED" if fine else "NOT PASSED")
    return fine


def mark():
    """Fingerprint of the code that passed the test against December."""
    import hashlib
    here = os.path.dirname(os.path.abspath(__file__))
    return hashlib.sha256(b"".join(open(f"{here}/{f}", "rb").read() for f in ("count.py", "along.py", "tornadoes.py"))).hexdigest()


def passed(folder):
    f = f"{folder}/december-passed"
    return os.path.exists(f) and open(f).read() == mark()


def files(folder, y):
    """The warnings that can matter in year y: its own file and its neighbors', never after 2022."""
    return pd.concat([warnings(f"{folder}/iem/TO_{m}.zip") for m in range(max(2008, y - 1), min(2022, y + 1) + 1)], ignore_index=True)


# ---------- everything ----------

def main(t, p, c, say=print):
    n, tm = len(t), p.t.to_numpy()
    start = t.start.to_numpy()
    L = lead(c["chain"], tm)
    way, first = tornado(p, L, n), tornado(p, L, n, start)
    top = t.groupby("day").size().nlargest(10).index
    r = np.random.default_rng(SEED)
    jit = [tornado(p, lead(c["chain"], tm + r.integers(-5, 6, n)[p.tor.to_numpy()]), n) for _ in range(20)]
    other = {"only the warning on, no chain": tornado(p, lead(c["single"], tm), n), "all 5 min earlier": tornado(p, lead(c["chain"], tm - 5), n), "all 5 min later": tornado(p, lead(c["chain"], tm + 5), n),
             "times off by up to 5 min": sum(jit) / len(jit)}
    if "wide" in c:
        other["1 mile of tolerance"] = tornado(p, lead(c["wide"], tm), n)
    h = hours(t, p, c["chain"])
    fit = h["unwarned"] & (h["fits"][60] | h["fits"][-60])
    by = h["unwarned"] & (r.random(n) < np.mean([h["fits"][x][h["unwarned"]].mean() for x in (-90, 90)]) * 2)  # about as many as fit by chance
    say(f"{n:,} tornadoes on {t.day.nunique():,} days")
    res = {}
    for what in ("A", "B", "C1", "C2"):
        W, k = draws(t.block.to_numpy(), None if what in "AB" else True)
        for o, worth in (("under5", 5.0), ("minutes", 2.0), ("none", 5.0)):
            y = way[o].to_numpy()
            d = number(t, y, what, W, k)
            sub = lambda m, z=y: number(t[np.asarray(m)].reset_index(drop=True), z[np.asarray(m)], what, share=SHARE(t) if m is not e1 and m is not e2 else SHARE(t) * [0, m is e1, 1, 1])[0]
            e1, e2 = (t.strength >= 1), (t.strength >= 2)
            need = {"start point": number(t, first[o].to_numpy(), what)[0], "EF1 and stronger": sub(e1), "without the ten biggest days": sub(~t.day.isin(top))}
            if what != "A":
                need["EF2 and stronger"] = sub(e2)
            else:
                f = t["first"]
                need["first of the day held equal"] = sum(sub((f == b).to_numpy()) * (f == b).mean() for b in (True, False))
            yr = None
            if what[0] == "C":
                *yr, v = yearly(t, y, what)
                gone = [2008, 2009, 2010, 2011] if what == "C1" else range(2012, 2023)
                x = np.arange(2008, 2023)
                for g in gone:
                    q = v[(x >= 2012) & (x != g)]
                    need[f"without {g}"] = q.mean() - v[(x < 2012) & (x != g)].mean() if what == "C1" else slope(q, x[(x >= 2012) & (x != g)])
            lo, hi = span(d, MAIN)
            res[what, o] = dict(value=d[0], r95=span(d, 0.05), r994=(lo, hi), years=yr, need=need, answer=verdict(d[0], lo, hi, need, yr, worth) if o != "none" else "beside it",
                                also={**{a: number(t, z[o].to_numpy(), what)[0] for a, z in other.items()}, "region and season too": adjusted(t, y, what), "without all that would fit an hour off (the most it could change)": sub(~fit), "as many as fit by chance left out at random": sub(~by)}, vanish=vanish(t, p, c["chain"], o, what))
            z = res[what, o]
            say(f"\n{what} {o}: {z['value']:+.2f}  95% [{z['r95'][0]:+.2f} to {z['r95'][1]:+.2f}]  99.4% [{lo:+.2f} to {hi:+.2f}]" + (f"  years as unit [{yr[0]:+.2f} to {yr[1]:+.2f}]" if yr else "") + f"  -> {z['answer']}")
            say("   must hold:", "; ".join(f"{a} {b:+.2f}" for a, b in need.items()))
            say("   beside:", "; ".join(f"{a} {b:+.2f}" for a, b in z["also"].items()), "; gone if that group's times are wrong by", z["vanish"], "min")
    return res


NAMES = dict(light=None, ring={0: "under 30 miles", 1: "30 to 60", 2: "60 to 90", 3: "90 and more"}, year=None, strength={0: "EF0, unrated", 1: "EF1", 2: "EF2", 3: "EF3 and more"},
             season={0: "Dec-Feb", 1: "Mar-May", 2: "Jun-Aug", 3: "Sep-Nov"}, region={0: "west of 100 W", 1: "100 to 92", 2: "92 to 85", 3: "east of 85"}, first={True: "first of the day", False: "later ones"})


def tables(t, p, c, say=print, area=None):
    """Side findings: plain shares for each group (nothing held equal but where it says so), 95% ranges, how long the tornadoes lasted, wrong hours."""
    n, tm, start = len(t), p.t.to_numpy(), t.start.to_numpy()
    L = lead(c["chain"], tm)
    y, s = tornado(p, L, n), tornado(p, L, n, start)
    y["late"] = 100.0 * (late(c["chain"], tm) & (L < 0))[start]  # at the start point: the warning came with the tornado or within 10 minutes
    h = hours(t, p, c["chain"])
    W, k = draws(t.block.to_numpy(), n=2000)
    one, zero = np.ones(1), np.zeros(n, int)

    def f(v, m, d=1):
        x = held(v, zero, m, one, W, k)
        a, b = np.nanpercentile(x[1:], [2.5, 97.5])
        return f"{x[0]:.{d}f} [{a:.{d}f}-{b:.{d}f}]"
    q = [("all", np.ones(n, bool))] + [(f"{g}: {(NAMES[g] or {}).get(v, v)}", (t[g] == v).to_numpy()) for g in NAMES for v in sorted(t[g].unique())]
    for name, m in q:
        w = {x: surplus(h, x, m) for x in (-120, -60, 60, 120)} if (h["unwarned"] & m).sum() > 50 else {}
        say(f"{name}: {m.sum()} on {t.day[m].nunique()} days, {t.minutes_long[m].mean():.1f} min long | under 5 min or none {f(y.under5, m)} | none {f(y.none, m)} | minutes {f(y.minutes, m)} | start: under 5 {f(s.under5, m)}, none {f(s.none, m)}, "
            f"minutes {f(s.minutes, m)}, within 10 min after {f(y.late, m)} | wrong hours, of 100 unwarned (least, most) {w}")
    say("held equal in strength:", {f"{g} {(NAMES[g] or {}).get(v, v)}": {o: round(float(held(y[o].to_numpy(), t.strength.to_numpy(), t[g] == v, SHARE(t))[0]), 1) for o in OUT} for g in ("light", "ring", "year") for v in sorted(t[g].unique())})
    say("moved by, unwarned that would be warned:", h["curve"])
    if area is not None:
        say("recorded per 10,000 square miles and year:", {NAMES["ring"][r]: [round(float(((t.ring == r) & (t.strength == e)).sum() / area[r] * 10000 / 15), 2) for e in range(4)] for r in range(4)})


def areas(folder):
    """Square miles of the lower 48 states in each ring around the radars."""
    import shapefile
    from tornadoes import far, radars
    z = zipfile.ZipFile(f"{folder}/ref/county.zip")
    n = [x[:-4] for x in z.namelist() if x.endswith(".shp")][0]
    r = shapefile.Reader(**{k: io.BytesIO(z.read(f"{n}.{k}")) for k in ("shp", "shx", "dbf")}, encoding="latin-1")
    land = shapely.unary_union([shapely.make_valid(shapely.geometry.shape(x.shape.__geo_interface__)) for x in r.iterShapeRecords() if x.record["STATE"] not in ("02", "15", "72")])
    la, lo = [v.ravel() for v in np.meshgrid(np.arange(24.55, 49.5, 0.1), np.arange(-124.95, -66.5, 0.1))]
    shapely.prepare(land)
    on = shapely.contains_xy(land, lo, la)
    la, lo, q = la[on], lo[on], radars(f"{folder}/ref/nexrad.json")
    d = far(la[:, None], lo[:, None], q.lat.to_numpy(), q.lon.to_numpy()).min(axis=1) / 1.609344
    return np.bincount(np.searchsorted([30, 60, 90], d), np.cos(np.radians(la)) * (0.1 * 69.09) ** 2, 4)


def dealt(t, p, c, say=print, times=200):
    """The fake: night and day, near and far, and the years dealt out again. None may come out clear more often than chance."""
    y = tornado(p, lead(c["chain"], p.t.to_numpy()), len(t)).under5.to_numpy()
    r = np.random.default_rng(SEED)
    for what, col, same in (("A", "light", ["strength", "region", "season", "ring"]), ("B", "ring", ["strength", "region", "season", "light"])):
        g = list(t.groupby(same).indices.values())
        v = []
        for _ in range(times):
            x = t[col].to_numpy().copy()
            for i in g:
                x[i] = x[r.permutation(i)]
            v.append(number(t.assign(**{col: x}), y, what)[0])
        say(f"FAKE {what}: {np.mean(v):+.2f} [{np.percentile(v, 2.5):+.2f} to {np.percentile(v, 97.5):+.2f}]")


if __name__ == "__main__":
    F = sys.argv[1]
    t, p = pd.read_pickle(f"{F}/tornadoes.pkl"), pd.read_pickle(f"{F}/points.pkl")
    if sys.argv[2:] == ["overlay"]:
        assert os.path.exists(f"{F}/go-abc"), "night, distance and years were given up (NOT-COUNTED.md)"
        y = (EPOCH + pd.to_timedelta(p.t, unit="min")).dt.year
        out = {"single": [], "chain": [], "wide": []}
        for n in range(2008, 2023):
            w = pd.concat([warnings(f"{F}/iem/TO_{m}.zip") for m in range(max(2008, n - 1), min(2022, n + 1) + 1)])
            w = w[w.b.between((pd.Timestamp(n, 1, 1) - EPOCH).days * 1440 - 300, (pd.Timestamp(n + 1, 1, 1) - EPOCH).days * 1440 + 600)].drop_duplicates(["event", "a", "b"])
            c = cover(p[y == n], w)
            out["single"].append(c["single"]), out["chain"].append(c["chain"]), out["wide"].append(cover(p[y == n], w, 1.609)["chain"])
        pd.to_pickle({k: pd.concat(v, ignore_index=True) for k, v in out.items()}, f"{F}/cover.pkl")
    elif sys.argv[2:] == ["december"]:
        assert os.path.exists(f"{F}/go"), "not before the reader's go"
        if os.path.exists(f"{F}/december-passed"):
            os.remove(f"{F}/december-passed")
        q = p.loc[t.start].reset_index(drop=True)
        l = np.full(len(q), -1)
        for y in range(2008, 2019):
            m = (t.year == y).to_numpy()
            z = q[m].reset_index(drop=True)
            l[m] = lead(cover(z, files(F, y))["single"], z.t.to_numpy())
        if old(t, l, {h: open(f"{F}/ref/days-{h}.txt").read().split() for h in ("first", "second")}):
            open(f"{F}/december-passed", "w").write(mark())
    else:
        assert os.path.exists(f"{F}/go-abc"), "night, distance and years were given up (NOT-COUNTED.md)"
        c = pd.read_pickle(f"{F}/cover.pkl")
        pd.to_pickle(main(t, p, c), f"{F}/result.pkl")
        tables(t, p, c, area=areas(F))
        dealt(t, p, c)
