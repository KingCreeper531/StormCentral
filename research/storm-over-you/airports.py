"""The second judge: thunder in airports' reports when the app says a storm is over the airport; and the cold season's tornadoes.
python airports.py <folder> choose|test "<limit>" [tornadoes]"""
import gzip
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

import judge as J
import replay as R
from limits import LIMITS, never_touched

COLS = ["dbz", "top", "vil", "poh", "posh", "hail", "meso", "tvs"]


def storms(day):
    d = R.ATTR(day)
    n = lambda c: pd.to_numeric(d[c], errors="coerce")
    q = pd.DataFrame(dict(valid=d.valid, radar=d.nexrad, lat=n("lat"), lon=n("lon"), dbz=n("max_dbz"), top=n("top"), vil=n("vil"), poh=n("poh"), posh=n("posh"), hail=n("max_size"), meso=pd.to_numeric(d.meso.str.extract(r"^(\d+)")[0], errors="coerce"), tvs=d.tvs.isin(["TVS", "ETVS"]).astype(int), frm=n("drct"), kt=n("sknt"), range=n("range")))
    q.loc[(q.range > 230) & (q.poh.fillna(0) + q.posh.fillna(0) + q.hail.fillna(0) == 0), ["poh", "posh", "hail"]] = np.nan
    # as lib/storm-eta isNotableCell: strong echo, severe hail, or any rotation
    return q[(q.dbz >= 50) | (q.posh >= 30) | (q.hail >= 1) | (q.meso > 0) | (q.tvs > 0)].drop_duplicates(["valid", "radar", "lat", "lon"]), d.groupby("nexrad").valid.unique()


def now(q, scans, t):
    """The list at t, each storm moved on to where it is then"""
    new = {r: v[(v <= t - pd.Timedelta(minutes=R.LATE)) & (v > t - pd.Timedelta(minutes=20))] for r, v in scans.items()}
    new = {r: v.max() for r, v in new.items() if len(v)}
    c = q[q.valid == q.radar.map(new)].copy()
    km, a = (c.kt.fillna(0) * 1.852 * (t - c.valid).dt.total_seconds() / 3600).to_numpy(), np.radians((c.frm.fillna(0) + 180).to_numpy())
    c["lat"], c["lon"] = c.lat + km * np.cos(a) / R.KM, c.lon + km * np.sin(a) / R.KM / np.cos(np.radians(c.lat))
    c["age"] = (t - c.valid).dt.total_seconds() / 60
    return c


def reports(day):
    a = pd.read_csv(gzip.open(f"{R.F}/asos/{day}.csv.gz"), low_memory=False)
    a["valid"] = pd.to_datetime(a.valid)
    a = a[a.lat.between(24.5, 49.5) & a.lon.between(-125, -66.5)].sort_values("valid")
    a["ts"] = a.wxcodes.fillna("").str.contains("TS")
    return a


def airport_day(day):
    q, scans = storms(day)
    a = reports(day)
    s = a.groupby("station").agg(lat=("lat", "first"), lon=("lon", "first"), n=("valid", "size"))
    s = s[s.n >= 20]
    by = {k: g for k, g in a[a.station.isin(s.index)].groupby("station")}
    out = []
    for t in pd.date_range(day, periods=96, freq="15min"):
        c = now(q, scans, t)
        for r in c.itertuples():
            d = R.far(s.lat.to_numpy(), s.lon.to_numpy(), r.lat, r.lon)
            for i in np.flatnonzero(d <= 5):
                g = by[s.index[i]]
                w = g[(g.valid >= t - pd.Timedelta(minutes=15)) & (g.valid <= t + pd.Timedelta(minutes=15))]
                # thunder begun before and not yet ended is in the last report before
                last = g[g.valid <= t].tail(1)
                if len(last) == 0 or t - last.valid.iloc[0] > pd.Timedelta(minutes=70):
                    continue
                temp = g[(g.valid <= t) & g.tmpf.notna()].tail(1).tmpf
                out.append((day, t, s.index[i], s.lat.iloc[i], s.lon.iloc[i], bool(w.ts.any() or last.ts.iloc[0]), temp.iloc[0] if len(temp) else np.nan, r.age, *[getattr(r, k) for k in COLS]))
    return pd.DataFrame(out, columns=["day", "t", "station", "lat", "lon", "lit", "temp", "age", *COLS])


def tornado_day(a):
    day, T = a
    q, scans = storms(day)
    o = []
    for r in T.itertuples():
        c = now(q, scans, r.t)
        c = c[R.far(c.lat.to_numpy(), c.lon.to_numpy(), r.BEGIN_LAT, r.BEGIN_LON) <= 16.1]
        c = c.assign(tornado=r.Index, day=day, t=r.t, ef=r.TOR_F_SCALE, tlat=r.BEGIN_LAT, tlon=r.BEGIN_LON)
        o.append(c if len(c) else pd.DataFrame([dict(tornado=r.Index, day=day, t=r.t, ef=r.TOR_F_SCALE, tlat=r.BEGIN_LAT, tlon=r.BEGIN_LON)]))
    return pd.concat(o)


def surroundings(x, need):
    """Freezing level and lightning before for the rows that need them: fetched for their times, at most 4 files at once."""
    import get
    os.makedirs(f"{R.F}/glm", exist_ok=True)
    bad = []

    def fetch(f, todo):
        def go(q):
            try:
                f(R.F, dict(t=q))
            except Exception as e:
                bad.append((q, repr(e)[:80]))
        with ThreadPoolExecutor(4) as p:
            list(p.map(go, todo))
        print(f"{f.__name__}: {len(todo)} times", flush=True)
    text = lambda t: pd.Timestamp(t).strftime("%Y-%m-%dT%H:%M")
    zero, before, need = np.full(len(x), np.nan), np.zeros(len(x), bool), need & at_most(x.top, 15)  # with a high top it's decided
    fetch(get.hrrr, sorted({text(pd.Timestamp(t).round("h")) for t in x.t[need]}))
    la, lo = x.lat.to_numpy(float), x.lon.to_numpy(float)
    for t in sorted(set(x.t[need])):
        i = np.flatnonzero(need & (x.t == t).to_numpy())
        if os.path.exists(f"{R.F}/hrrr/{pd.Timestamp(t).round('h'):%Y%m%d%H}.grib2"):
            zero[i] = R.ground(pd.Timestamp(t), la[i], lo[i])[1]
    # and lightning only where neither the top nor the freezing level keeps the word
    ask = need & (zero < 8)
    fetch(get.flashes, sorted({text(t) for t in x.t[ask]}))
    for t in sorted(set(x.t[ask])):
        i = np.flatnonzero(ask & (x.t == t).to_numpy())
        p = f"{R.F}/glm/{pd.Timestamp(t):%Y%m%d%H%M}.npz"
        if os.path.exists(p) and int(np.load(p)["files"]) >= 200:
            before[i] = R.lightning(pd.Timestamp(t), la[i], lo[i], np.full(len(i), 15.0))[1]
        else:
            zero[i] = np.nan  # not known: the word stays
            print("no lightning data", t)
    print("failed", bad)
    return x.assign(zero=zero, before=before)


def at_most(v, x):
    return (np.asarray(v, float) < x)


if __name__ == "__main__":
    R.F, half, limit = sys.argv[1:4]
    M = pd.read_json(f"{R.F}/moments.json", convert_dates=False)
    if "tornadoes" in sys.argv:
        T = pd.read_csv(f"{R.F}/tornadoes.csv", parse_dates=["t"])
        with Pool(4) as p:
            x = pd.concat(p.map(tornado_day, list(T.groupby(T.t.dt.strftime("%Y-%m-%d")))), ignore_index=True)
        w = J.warnings(R.F, (2021, 2022))
        x["warned"] = J.warned(w, x.t, x.tlat, x.tlon)
        x["zero"] = x["temp"] = np.nan
        x["before"] = False
        some = x[x.dbz.notna() | x.top.notna()].copy()
        some["always"] = never_touched(some)
        low = ~(some.always | (some.top >= 15)).groupby(some.tornado).transform("any").to_numpy()
        some = surroundings(some.assign(lat=some.tlat, lon=some.tlon).reset_index(drop=True), low)
        some["keeps"] = np.asarray(LIMITS[limit](some), bool)
        g = some.groupby("tornado").agg(keeps=("keeps", "any"), always=("always", "any"), top=("top", "max"), dbz=("dbz", "max"), ef=("ef", "first"), t=("t", "first"), warned=("warned", "any"))
        print(f"{len(T)} tornadoes of November to March, 2021 and 2022, on {T.t.dt.date.nunique()} days; with a storm of the list within 10 miles at their start: {len(g)}")
        print(f"  word kept by the limit alone: {g.keeps.sum()}; or by rotation, hail or a warning: {(g.keeps | g.always).sum()}; lost: {(~(g.keeps | g.always)).sum()}")
        print(g[~(g.keeps | g.always)].to_string())
        print("  not touched because of a warning only:", int((~g.keeps & g.always).sum()))
        sys.exit()
    days = [d for d in sorted(set(M[M.half == half].day)) if os.path.exists(f"{R.F}/asos/{d}.csv.gz")]
    print(len(days), "days with airports")
    named = set(M[M.named].day)
    with Pool(4) as p:
        x = pd.concat(p.map(airport_day, days), ignore_index=True)
    w = J.warnings(R.F, (2021, 2022) if half == "choose" else (2026,))
    x["warned"] = J.warned(w, x.t, x.lat, x.lon)
    x["always"] = never_touched(x)
    cold = (x.lit & (x.temp < 50)).to_numpy()
    x = surroundings(x, cold & ~x.always.to_numpy())
    x["keeps"] = np.asarray(LIMITS[limit](x), bool)
    x["ok"] = x.keeps | x.always
    x["ok2"] = np.asarray(LIMITS[limit.replace(", or lightning before", "")](x), bool) | x.always
    d = x.groupby(["day", "t", "station"]).agg(lit=("lit", "any"), temp=("temp", "first"), top=("top", "max"), dbz=("dbz", "max"), poh=("poh", "max"), vil=("vil", "max"), age=("age", "min"), ok=("ok", "any"), ok2=("ok2", "any"), zero=("zero", "first"), before=("before", "first"), always=("always", "any"), warned=("warned", "any")).reset_index()
    d["word"] = np.where(d.age <= 10, "surely", "maybe")
    d.to_pickle(f"{R.F}/airports-{half}.pkl")
    for n, k in (("", ~d.day.isin(named)), ("NAMED DAYS, ", d.day.isin(named))):
        e = d[k].reset_index(drop=True)
        D = J.Days(e.day)
        J.groups(e, D, f"{n}AIRPORTS, thunder reported")
        lit, cold = e.lit.to_numpy(), (e.temp < 50).to_numpy()
        for a, m in (("lost below 50 F", lit & cold), ("lost below 40 F", lit & (e.temp < 40).to_numpy())):
            print(f"  LIMIT {limit}, {a}:", J.say(D.share(~e.ok, m)))
            print(f"     without the lightning part:", J.say(D.share(~e.ok2, m)))
        m = lit & cold & ~e.ok.to_numpy()
        if m.any():
            print(e[m].sort_values("temp")[["t", "station", "temp", "top", "dbz", "poh", "vil", "zero", "before"]].head(60).to_string())
