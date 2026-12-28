"""The count (PLAN.md).
python judge.py <folder> <folder of the first count> cases learn|test         lays the judges beside every case: cases-<half>.pkl
python judge.py <folder> <folder of the first count> learn                    chooses the two limits
python judge.py <folder> <folder of the first count> test "<page>" "<phone>"  once"""
import glob
import gzip
import json
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../storm-over-you"))
import importlib.util

import replay as R

spec = importlib.util.spec_from_file_location("over", os.path.join(HERE, "../storm-over-you/judge.py"))
over = importlib.util.module_from_spec(spec)
spec.loader.exec_module(over)
Days, warned = over.Days, over.warned
MILE10, MILE20 = 16.1, 32.2
E = ["lat", "lon", "dbz", "top", "vil", "poh", "posh", "hail", "meso", "tvs", "frm", "kt"]
KINDS = ("TORNADO", "WATERSPOUT", "WATER SPOUT", "LANDSPOUT", "FUNNEL", "HAIL", "TSTM WND", "LIGHTNING")


def far(a, b, c, d):
    return R.far(np.asarray(a, float), np.asarray(b, float), np.asarray(c, float), np.asarray(d, float))


def flash(f, la, lo, a, b, km):
    """Whether one of the flashes (lat, lon, minute; sorted by lat) lies within km of a place between minutes a and b"""
    q = f[np.searchsorted(f[:, 0], la - km / 100):np.searchsorted(f[:, 0], la + km / 100)]
    q = q[(q[:, 2] >= a) & (q[:, 2] <= b)]
    return bool(len(q) and (far(la, lo, q[:, 0], q[:, 1]) <= km).any())


def never(e):
    """Rotation, hail: always a storm. e: entries"""
    return ((e.tvs > 0) | (e.meso.fillna(0) >= 5) | (e.hail.fillna(0) >= 0.5) | (e.posh.fillna(0) >= 30)).any()


GRID = {}


def ground(path, la, lo):
    """As replay.ground: °F and the freezing level above the ground (thousand feet). The grid is the same in every file, so its points are looked up once."""
    import eccodes as ec
    from scipy.spatial import cKDTree
    v = []
    with open(path, "rb") as f:
        while (g := ec.codes_grib_new_from_file(f)) is not None:
            if not GRID:
                a, b = ec.codes_get_array(g, "latitudes"), ec.codes_get_array(g, "longitudes") - 360
                GRID["n"], GRID["tree"] = len(a), cKDTree(np.column_stack([a * R.KM, b * R.KM * 0.78]))
            v.append(ec.codes_get_values(g))
            ec.codes_release(g)
    assert len(v[0]) == GRID["n"]
    k = GRID["tree"].query(np.column_stack([la * R.KM, lo * R.KM * 0.78]))[1]
    return (v[0][k] - 273.15) * 1.8 + 32, np.where(v[1][k] > 9000, np.nan, np.maximum(v[1][k] - v[2][k], 0)) * 3.28084 / 1000


def block(a):
    """One block's cases with lightning and reports, and the entries of their storms."""
    b, P, F = a
    rows, ent = [], []
    t0, g = pd.Timestamp(b["t"]), f"{F}/glm/{pd.Timestamp(b['t']):%Y%m%d%H%M}.npz"
    z = np.load(g) if os.path.exists(g) else None
    whole = {w: z is not None and len(z["west" if w else "east"]) >= 44 for w in (False, True)}  # 230 minutes in steps of five are 46
    f = z["f"] if z is not None else np.zeros((0, 3))
    f = f[np.argsort(f[:, 0])]
    lsr = json.load(open(f"{F}/lsr/{b['day']}.json"))["features"]
    L = [(x["geometry"]["coordinates"][1], x["geometry"]["coordinates"][0], (pd.Timestamp(x["properties"]["valid"]).tz_localize(None) - t0).total_seconds() / 60) for x in lsr if str(x["properties"].get("typetext", "")).upper().startswith(KINDS) and not str(x["properties"].get("typetext", "")).upper().startswith("NON")]
    L = np.array(L).reshape(-1, 3)
    for kind in ("told", "lines"):
        for c in b[kind]:
            la, lo = P[c["i"]]
            m = (pd.Timestamp(c["now"], unit="ms") - t0).total_seconds() / 60
            end = m + max(s["eta"] for s in c["storms"]) + 30
            n = len(rows)
            e = [x for s in c["storms"] for x in s["entries"]]
            q = L[(L[:, 2] >= m - 15) & (L[:, 2] <= end)]
            rows.append(dict(kind=kind, day=b["day"], block=b["t"], named=b["named"], place=c["i"], lat=la, lon=lo, m=m, end=end, t=t0 + pd.Timedelta(minutes=m), eta=c["storms"][0]["eta"], again=c.get("again", False), storms=len(c["storms"]),
                             whole=whole[lo < -106], lit=flash(f, la, lo, m - 15, end, MILE10), before=flash(f, la, lo, m - 15, m, MILE10),
                             storm10=any(flash(f, x[0], x[1], m - 15, m, MILE10) for x in e), storm20=any(flash(f, x[0], x[1], m - 15, m, MILE20) for x in e), report=bool(len(q) and (far(la, lo, q[:, 0], q[:, 1]) <= MILE10).any())))
            ent += [(n, *x) for x in e]
    return rows, ent


def cases(W, F, G, half):
    """One row for each notification and each line on the page; and the entries of its storms."""
    from multiprocessing import Pool
    P, wmem, rows, ent = np.array(W["places"]), over.warnings(G, (2021, 2022) if half == "learn" else (2026,)), [], []
    with Pool(4) as p:
        for r, x in p.imap(block, [(b, P, F) for b in W["blocks"]], chunksize=1):
            ent += [(n + len(rows), *v) for n, *v in x]
            rows += r
    c, e = pd.DataFrame(rows), pd.DataFrame(ent, columns=["n", *E]).astype(float).astype(dict(n=int))
    c["temp"] = c["zero"] = np.nan
    for h, ix in c.groupby(c.t.dt.round("h")).groups.items():
        if os.path.exists(f"{F}/hrrr/{h:%Y%m%d%H}.grib2"):
            c.loc[ix, "temp"], c.loc[ix, "zero"] = ground(f"{F}/hrrr/{h:%Y%m%d%H}.grib2", c.lat[ix].to_numpy(), c.lon[ix].to_numpy())
    # warned at the look, at the place or where a storm is: never touched. Any time until the end: a judge
    e["warned"] = warned(wmem, c.t.to_numpy()[e.n], e.lat, e.lon)
    c["warned"] = warned(wmem, c.t, c.lat, c.lon) | e.groupby("n").warned.any().reindex(c.index).fillna(False).to_numpy(bool)
    import shapely
    i, j = shapely.STRtree(wmem["shape"].to_numpy()).query(shapely.points(c.lon, c.lat), predicate="intersects")
    ok = (wmem.a.to_numpy()[j] <= (c.t + pd.to_timedelta(c.end - c.m, unit="min")).to_numpy()[i]) & (wmem.b.to_numpy()[j] > c.t.to_numpy()[i])
    c["warning"] = np.isin(np.arange(len(c)), i[ok])
    c["always"] = c.warned | ((e.tvs > 0) | (e.meso.fillna(0) >= 5) | (e.hail.fillna(0) >= 0.5) | (e.posh.fillna(0) >= 30)).groupby(e.n).any().reindex(c.index).fillna(True).astype(bool)
    return c, e


def thunder(c, F):
    """Airports: thunder reported within 10 miles in the same time. NaN where no airport reports there."""
    out = np.full(len(c), np.nan)
    for day, ix in c.groupby("day").groups.items():
        p = f"{F}/asos/{day}.csv.gz"
        if not os.path.exists(p):
            continue
        a = pd.read_csv(gzip.open(p), low_memory=False)
        a["valid"], a["ts"] = pd.to_datetime(a.valid), a.wxcodes.fillna("").str.contains("TS")
        s = a.groupby("station").agg(lat=("lat", "first"), lon=("lon", "first"))
        by = {k: (g.valid.to_numpy(), g.ts.to_numpy()) for k, g in a.sort_values("valid").groupby("station")}
        memo = {}
        for i in ix:
            r = c.loc[i]
            k = (r.place, r.m, r.end)
            if k not in memo:
                n = s.index[far(r.lat, r.lon, s.lat, s.lon) <= MILE10]
                lo, hi = (r.t - pd.Timedelta(minutes=15)).to_datetime64(), (r.t + pd.Timedelta(minutes=r.end - r.m)).to_datetime64()
                seen = [x[(v >= lo) & (v <= hi)] for v, x in (by[q] for q in n)]
                seen = [x for x in seen if len(x)]
                memo[k] = np.nan if not seen else float(any(x.any() for x in seen))
            out[i] = memo[k]
    return out


# ---------- the limits ----------

def ge(v, x):
    v = np.asarray(v, float)
    return np.isnan(v) | (v >= x)


def limits():
    """name -> (rank, by the storms' entries or None, by the case or None). Simpler ones have a lower rank. A case stays if one of the two says so."""
    ent = {f"top {x}": (lambda e, x=x: ge(e.top, x)) for x in (15, 18, 20, 22, 25)} | {f"liquid {x}": (lambda e, x=x: ge(e.vil, x)) for x in (5, 10, 15)} | {"hail chance": lambda e: ge(e.poh, 0.5)}
    near = {"flash 10 miles from the storm": lambda c: c.storm10, "flash 20 miles from the storm": lambda c: c.storm20}
    here = {"flash 10 miles from the place": lambda c: c.before}
    cold = {f"{x} F": (lambda c, x=x: ge(c.temp, x)) for x in (40, 45, 50, 55, 60)} | {f"freezing level {x}": (lambda c, x=x: ge(c.zero, x)) for x in (4, 6, 8, 10)}
    o = {n: (0, g, []) for n, g in ent.items()}
    o |= {n: (1, None, [g]) for n, g in (near | here).items()}
    o |= {n: (3, None, [g]) for n, g in cold.items()}
    o |= {f"{a} or {b}": (2, g, [h]) for a, g in ent.items() for b, h in near.items()}
    o |= {f"{a} or {b}": (4, g, [h]) for a, g in ent.items() for b, h in cold.items()}
    o |= {f"{a} or {b}": (4, None, [h, k]) for a, h in cold.items() for b, k in near.items()}
    o |= {f"{a} or {b} or {d}": (5, g, [h, k]) for a, g in ent.items() for b, h in cold.items() for d, k in near.items()}
    return o


LIMITS = limits()


def stays(c, e, name):
    """Which cases stay storms by this limit. c and e belong together by e.n = position in c."""
    _, g, hs = LIMITS[name]
    s = c.always.to_numpy(bool).copy()
    if g is not None:
        np.logical_or.at(s, e.n.to_numpy(), np.asarray(g(e), bool))
    for h in hs:
        s |= np.asarray(h(c), bool)
    return s


def part(c, e, m):
    """The cases of a mask, numbered anew, with their entries."""
    k = np.flatnonzero(np.asarray(m))
    new = pd.Series(np.arange(len(k)), index=k)
    q = e[e.n.isin(k)].copy()
    q["n"] = q.n.map(new)
    return c.iloc[k].reset_index(drop=True), q.reset_index(drop=True)


ALLOWED = dict(lines=(2, 5, 3, 10, 50), told=(5, 15, 7, 20, 70))  # lost when choosing: all, cold; in the test: all, cold; false cold ones taken away


def score(c, D, s):
    real, cold = c.real.to_numpy(bool), (c.temp < 50).to_numpy()
    own = (c.thunder.fillna(0).astype(bool) | c.report | c.warning).to_numpy()
    return dict(lost=D.share(~s, real), lost_cold=D.share(~s, real & cold), away_cold=D.share(~s, ~real & cold), away=D.share(~s, ~real), lost_own=D.share(~s, own), lost_own_cold=D.share(~s, own & cold))


def choose(c, e, D, kind):
    a, b, *_ = ALLOWED[kind]
    T = {n: score(c, D, stays(c, e, n)) for n in LIMITS}
    ok = [n for n, v in T.items() if v["lost"][0] <= a and not v["lost_cold"][0] > b]
    if not ok:
        return T, ok, None, None
    best = max(ok, key=lambda n: T[n]["away_cold"][0])
    pick = min((n for n in ok if T[n]["away_cold"][0] >= T[best]["away_cold"][0] - 3), key=lambda n: (LIMITS[n][0], -T[n]["away_cold"][0]))
    return T, ok, best, pick


say = over.say


def twice(c, e):
    """Notifications of a storm that the same place was told of within 90 minutes: carried back along its track to the earlier time, within 8 km."""
    first = e.groupby("n").first()
    out = np.zeros(len(c), bool)
    for _, g in c.groupby(["block", "place"]):
        ix = g.sort_values("m").index
        for k, i in enumerate(ix):
            for j in ix[:k]:
                dt = c.m[i] - c.m[j]
                if not 0 < dt <= 90 or i not in first.index or j not in first.index:
                    continue
                x, y = first.loc[i], first.loc[j]
                km = 0 if np.isnan(x.kt) or np.isnan(x.frm) else x.kt * 1.852 * dt / 60
                a = np.radians(0 if np.isnan(x.frm) else x.frm)
                la = x.lat + km * np.cos(a) / R.KM
                out[i] |= bool(far(la, x.lon + km * np.sin(a) / R.KM / np.cos(np.radians(la)), y.lat, y.lon) <= 8)
    return out


def tables(c, e, D, title):
    print(f"\n{title}: of 100, real by one of the three judges")
    row = lambda n, m: print(f"  {n}: {say(D.share(c.real, m))}")
    row("all", np.ones(len(c), bool))
    for n, v in (("lightning alone", c.lit), ("airports alone, where there is one", None), ("reports or a warning alone", c.report | c.warning)):
        print(f"    {n}: {say(D.share(c.thunder.fillna(0), c.thunder.notna()) if v is None else D.share(v))}")
    if "fake" in c:
        print("    FAKE, lightning of the next day of the list:", say(D.share(c.fake)))
    month = pd.to_datetime(c.day).dt.month
    for n, m in (("December to February", month.isin([12, 1, 2])), ("March to May", month.isin([3, 4, 5])), ("June to August", month.isin([6, 7, 8])), ("September to November", month.isin([9, 10, 11]))):
        row(n, m)
    for a, b in ((-99, 30), (30, 40), (40, 50), (50, 60), (60, 70), (70, 199)):
        row(f"{a} to {b} F", c.temp.between(a, b, inclusive="left"))
    for n, m in (("due within 15 minutes", c.eta <= 15), ("16 to 30", c.eta.between(16, 30)), ("31 to 60", c.eta > 30), ("never touched", c.always), ("flash within 10 miles of the storm", c.storm10), ("none within 20 miles", ~c.storm20)):
        row(n, m)


def main(c, e, half, names=None):
    out = {}
    c["real"] = c.lit | c.thunder.fillna(0).astype(bool) | c.report | c.warning
    print("left out, satellite files missing:", int((~c.whole).sum()), "of", len(c))
    c, e = part(c, e, c.whole)
    for kind, title in (("lines", "THE LINE ON THE PAGE"), ("told", "THE NOTIFICATION")):
        q, f = part(c, e, (c.kind == kind) & ~c.named)
        D = Days(q.day)
        tables(q, f, D, title)
        if half == "learn":
            T, ok, best, pick = choose(q, f, D, kind)
            print(f"  LIMITS: {len(ok)} of {len(T)} allowed; best {best}; chosen {pick}")
            for n in sorted(ok, key=lambda n: -T[n]["away_cold"][0])[:15] + sorted((n for n in T if n not in ok and LIMITS[n][0] < 2), key=lambda n: T[n]["lost"][0]):
                print(f"  {'*' if n == pick else ' '} {n}: lost {say(T[n]['lost'])}, below 50 F {say(T[n]['lost_cold'])}; away below 50 F {say(T[n]['away_cold'])}, all {say(T[n]['away'])}")
        else:
            pick = names[kind]
        out[kind] = pick
        if pick:
            for named in (False, True):
                q, f = part(c, e, (c.kind == kind) & (c.named == named))
                if not len(q):
                    continue
                D, s = Days(q.day), stays(q, f, pick)
                v = score(q, D, s)
                print(f"\n  {'NAMED DAYS, ' if named else ''}LIMIT {pick}")
                for n, k in (("real ones lost", "lost"), ("  below 50 F", "lost_cold"), ("  by airports and reports alone", "lost_own"), ("  the same below 50 F", "lost_own_cold"), ("false ones taken away below 50 F", "away_cold"), ("  at all temperatures", "away")):
                    print(f"    {n}: {say(v[k])}")
                print("    of 100 that remain, real:", say(D.share(q.real, s)), "; below 50 F", say(D.share(q.real, s & (q.temp < 50).to_numpy())))
                gone = q[~s & q.real.to_numpy(bool)]
                gone.assign(kind=kind).to_pickle(f"{sys.argv[1]}/lost-{half}-{kind}{'-named' if named else ''}.pkl") if len(sys.argv) > 1 and os.path.isdir(sys.argv[1]) else None
                if not named and half == "test":
                    a, b, ta, tb, tw = ALLOWED[kind]
                    fine = [v["lost"][0] <= ta, not v["lost_cold"][0] > tb, v["away_cold"][0] >= tw]
                    print("    HOLDS" if all(fine) else "    DOESN'T HOLD", dict(lost=bool(fine[0]), lost_cold=bool(fine[1]), taken_away=bool(fine[2])), "| real ones below 50 F:", v["lost_cold"][3])
        if kind == "told":
            q, f = part(c, e, (c.kind == kind) & ~c.named)
            print("  of the same storm as an earlier one for that place:", say(Days(q.day).share(twice(q, f))), "| told again under its old name:", say(Days(q.day).share(q.again)))
    return out


def fake(c, F):
    """The next day of the list at the same minutes of its block"""
    b = {x["t"]: x for x in json.load(open(f"{F}/blocks.json"))}
    order = sorted(c.block.unique())
    nxt = dict(zip(order, order[1:] + order[:1]))
    out = np.zeros(len(c), bool)
    for k, ix in c.groupby("block").groups.items():
        p = f"{F}/glm/{pd.Timestamp(nxt[k]):%Y%m%d%H%M}.npz"
        f = np.load(p)["f"] if os.path.exists(p) else np.zeros((0, 3))
        f = f[np.argsort(f[:, 0])]
        out[ix] = [flash(f, r.lat, r.lon, r.m - 15, r.end, MILE10) for r in c.loc[ix].itertuples()]
    return out


if __name__ == "__main__":
    F, G = sys.argv[1:3]
    if sys.argv[3] == "cases":
        half = sys.argv[4]
        c, e = cases(json.load(open(f"{F}/way-{half}.json")), F, G, half)
        c["fake"] = fake(c, F)
        c["thunder"] = thunder(c, F)
        pd.to_pickle((c, e), f"{F}/cases-{half}.pkl")
        print(len(c), "cases")
    else:
        half = sys.argv[3]
        c, e = pd.read_pickle(f"{F}/cases-{half}.pkl")
        assert c.thunder.notna().any(), "the airports are missing"
        if half == "test":
            assert not os.path.exists(f"{F}/opened"), "the test days have been opened already"
            assert sys.argv[4] in LIMITS and sys.argv[5] in LIMITS
            open(f"{F}/opened", "w").write(" | ".join(sys.argv[4:6]))
            main(c, e, half, dict(lines=sys.argv[4], told=sys.argv[5]))
        else:
            main(c, e, half)
