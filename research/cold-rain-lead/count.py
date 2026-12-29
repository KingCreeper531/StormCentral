"""RULE.md, counted: `count.py <folder> page <page.mjs>` runs the app on every moment and says which flashes are needed (glm-needed.json); `count.py <folder>` counts."""
import json, os, subprocess, sys, tempfile
from multiprocessing import Pool
import numpy as np, pandas as pd, shapely
import get
F = sys.argv[1]; KM, PLACES, LATE, FLASH_KM = 111.195, 10000, 3, 32.2
def places():
    b = pd.read_csv(f"{F}/cenbg.txt", encoding="utf-8-sig"); b = b[~b.STATEFP.isin([2, 15, 72])]
    k = np.random.default_rng(get.SEED).choice(len(b), PLACES, p=b.POPULATION / b.POPULATION.sum()); return b[["LATITUDE", "LONGITUDE"]].to_numpy(float)[k]
P = places(); M = json.load(open(f"{F}/moments.json"))
far = lambda a, b, c, d: KM * np.hypot(a - c, (b - d) * np.cos(np.radians((a + c) / 2)))
def spots(m):
    """The places of a moment: all, or for a squall up to 20 in it."""
    if m["part"] != "squall": return P
    q = SQ[SQ.id == m["id"]].sort_values("a").shape_.iloc[0]
    b = pd.read_csv(f"{F}/cenbg.txt", encoding="utf-8-sig"); la, lo = b.LATITUDE.to_numpy(float), b.LONGITUDE.to_numpy(float)
    i = np.flatnonzero(shapely.contains_xy(q, lo, la)); r = np.random.default_rng(int(pd.Timestamp(m["t"]).timestamp()))
    if not len(i): c = q.representative_point(); return np.array([[c.y, c.x]])
    return np.column_stack([la, lo])[r.choice(i, min(20, len(i)), replace=False)]
def attr(t):
    out = []
    for d in {f"{t:%Y-%m-%d}", f"{t - pd.Timedelta(hours=1):%Y-%m-%d}"}:
        d = pd.read_csv(f"{F}/attr/{d}.csv.gz", dtype=dict(VALID=str), keep_default_na=False); d.columns = [c.lower() for c in d.columns]
        d["valid"] = pd.to_datetime(d.valid, format="%Y%m%d%H%M"); out.append(d.rename(columns=dict(maz_dbz_h="max_dbz_height")))
    d = pd.concat(out).drop_duplicates(); d = d[(d.valid <= t - pd.Timedelta(minutes=LATE)) & (d.valid > t - pd.Timedelta(minutes=45))]
    return d[d.valid == d.groupby("nexrad").valid.transform("max")]
grid = None
def air(t, at):
    """°F by HRRR's analysis of the nearest hour."""
    global grid
    import eccodes as e
    from scipy.spatial import cKDTree
    with open(f"{F}/hrrr/{t.round('h'):%Y%m%d%H}.grib2", "rb") as f:
        g = e.codes_grib_new_from_file(f)
        if grid is None: a, o = e.codes_get_array(g, "latitudes"), e.codes_get_array(g, "longitudes"); o = np.where(o > 180, o - 360, o); grid = cKDTree(np.column_stack([a * KM, o * KM * .78]))
        v = e.codes_get_values(g); e.codes_release(g)
    return (v[grid.query(np.column_stack([at[:, 0] * KM, at[:, 1] * KM * .78]))[1]] - 273.15) * 1.8 + 32
def page(m):
    t, at = pd.Timestamp(m["t"]), spots(m); d = attr(t)
    with tempfile.TemporaryDirectory() as q:
        json.dump(dict(now=int(t.timestamp() * 1000), rows=d.assign(valid=d.valid.dt.strftime("%Y-%m-%dT%H:%M:%SZ")).to_dict("records"), places=at.tolist()), open(f"{q}/i", "w"), default=str)
        subprocess.run(["node", sys.argv[3], f"{q}/i", f"{q}/o"], check=True); said = json.load(open(f"{q}/o"))
    f = air(t, at); need = set()
    for i, over, passing, storms in said:
        if storms and not over and not passing and f[i] < 50 and all(s[1] for s in storms): need |= {(m["t"], c[1] < -106) for s in storms for c in s[2]}
    return dict(m, at=at.tolist(), f=np.round(f, 1).tolist(), said=said, need=sorted(need), radars=int(d.nexrad.nunique()))
def wet(t, at):
    """The strongest echo within 2 km by NOAA's national picture, dBZ; nan without a picture."""
    import eccodes as e, gzip
    p = f"{F}/mrms/{t:%Y%m%d%H%M}.gz"
    if not os.path.exists(p): return np.full(len(at), np.nan)
    g = e.codes_new_from_message(gzip.open(p).read()); la0, lo0 = e.codes_get(g, "latitudeOfFirstGridPointInDegrees"), e.codes_get(g, "longitudeOfFirstGridPointInDegrees"); lo0 -= 360 * (lo0 > 180)
    nx, ny = e.codes_get(g, "Ni"), e.codes_get(g, "Nj"); assert (nx, ny) == (7000, 3500) and la0 > 50, (nx, ny, la0)
    a = e.codes_get_values(g).reshape(ny, nx); e.codes_release(g); o = np.zeros(len(at))
    for i, (la, lo) in enumerate(at):
        y, x = (la0 - la) * 100, (lo - lo0) * 100; r, w = 200 / KM, 200 / KM / np.cos(np.radians(la)); o[i] = a[int(np.ceil(y - r)):int(y + r) + 1, int(np.ceil(x - w)):int(x + w) + 1].max()
    return o
def holds(w, t, at, a=0, b=0):
    """Whether one holds at t; and with a, b: whether one begins to hold between a and b minutes later that didn't at t."""
    out = np.zeros(len(at), bool); q = w[(w.b > t) & (w.a <= t + pd.Timedelta(minutes=b))]
    if not b: q = q[q.a <= t]
    else: q = q[q.a > t]
    for s in q.shape_: out |= shapely.contains_xy(s, at[:, 1], at[:, 0])
    return out
def look(m):
    t, at, f = pd.Timestamp(m["t"]), np.array(m["at"]), np.array(m["f"])
    now = np.any([holds(w, t, at) for w in WARN.values()], axis=0); later = {k: holds(w, t, at, 0, 60) for k, w in WARN.items()}
    kind = np.where(f < 50, "N", "warm").astype(object); flash = {}
    for i, over, passing, storms in m["said"]:
        if not storms or over or passing: kind[i] = "-"; continue
        kind[i] = "O"
        if f[i] < 50 and all(s[1] for s in storms):
            lit = False
            for s in storms:
                for la, lo in s[2]:
                    side = "west" if lo < -106 else "east"
                    if side not in flash:
                        z = np.load(f"{F}/glm/{t:%Y%m%d%H%M}-{side}.npz"); flash[side] = z["f"] if int(z["files"]) >= 40 else None
                    if flash[side] is None: lit = None; break
                    if (far(la, lo, flash[side][:, 0], flash[side][:, 1]) <= FLASH_KM).any(): lit = True
                if lit is None: break
            kind[i] = "?" if lit is None else "O" if lit else "E"
    kind[now] = "warned"; first = np.full(len(at), np.nan)
    for i, _, _, storms in m["said"]:
        if storms: first[i] = min(s[0] for s in storms)
    return pd.DataFrame(dict(part=m["part"], id=m.get("id"), t=t, day=m["t"][:10], la=at[:, 0], lo=at[:, 1], f=f, kind=kind, eta=first, dbz=wet(t, at), W=later["TO"] | later["SV"] | later["FF"], Q=later["SQ"]))
def share(q, y, days):
    n = q.groupby("day").size().reindex(days, fill_value=0).to_numpy(float); a = q[y].groupby(q.day).sum().reindex(days, fill_value=0).to_numpy(float); r = np.random.default_rng(1)
    if not n.sum(): return "-"
    k = r.integers(0, len(days), (1000, len(days))); s = 100 * a[k].sum(1) / np.maximum(n[k].sum(1), 1); held = int((n > 0).sum())
    hi = 100 * min(1, 3 / held) if not a.sum() else np.percentile(s, 97.5)
    return f"{100 * a.sum() / n.sum():.2f} ({np.percentile(s, 2.5):.2f}-{hi:.2f}{', rule of three' if not a.sum() else ''}); {int(a.sum())} of {int(n.sum())} on {int((a > 0).sum())} of {held} days"
if __name__ == "__main__":
    SQ = get.shapes(F, "SQ").rename(columns=dict(shape="shape_"))
    if len(sys.argv) > 2:
        with Pool(4) as p: R = p.map(page, M, chunksize=4)
        json.dump(R, open(f"{F}/page.json", "w")); need = sorted({tuple(x) for r in R for x in r["need"]}); json.dump(need, open(f"{F}/glm-needed.json", "w"))
        print(len(R), "moments;", len(need), "pictures of lightning needed; radars at a moment, median", int(np.median([r["radars"] for r in R]))); sys.exit()
    WARN = {k: get.shapes(F, k).rename(columns=dict(shape="shape_")) for k in ("TO", "SV", "FF", "SQ")}
    with Pool(4) as p: D = pd.concat(p.map(look, json.load(open(f"{F}/page.json")), chunksize=4), ignore_index=True)
    D.to_pickle(f"{F}/looks.pkl"); L = D[D.part != "squall"].copy(); days = sorted(L.day.unique()); L["wet"], L["wet15"] = L.dbz >= 20, L.dbz >= 15
    print(len(L), "looks on", len(days), "days;", L.kind.value_counts().to_dict())
    known = L[L.dbz.notna()]; E = known[known.kind == "E"]
    groups = [("E, the sentence", L[L.kind == "E"]), ("  raining or snowing there already", E[E.wet]), ("  not yet", E[~E.wet]), ("  arrival up to 15 min", L[(L.kind == "E") & (L.eta <= 15)]), ("  16 to 60 min", L[(L.kind == "E") & (L.eta > 15)]), ("O, other storms", L[L.kind == "O"]), ("  O under 50 F", L[(L.kind == "O") & (L.f < 50)]),
              ("N, no sentence, under 50 F", L[L.kind == "N"]), ("  R, of these raining or snowing", known[(known.kind == "N") & known.wet])]
    for y, n in (("W", "tornado, thunderstorm or flash flood warning within the hour"), ("Q", "snow squall warning within the hour")):
        print(f"\n{n}, of 100:"); [print(f"  {g}: {share(q, y, days)}") for g, q in groups]
    print("\nraining or snowing at the place already, of 100 of E:"); print("  20 dBZ within 2 km:", share(E, "wet", days)); print("  15 dBZ:", share(E, "wet15", days)); print("  the same for N:", share(known[known.kind == "N"], "wet", days))
    for a, b in ((-99, 28), (28, 36), (36, 42), (42, 50)): print(f"  {a} to {b} F:", share(E[(E.f >= a) & (E.f < b)], "wet", days))
    S = D[(D.part == "squall")]; print("\n20 minutes before a squall warning, in its area:", len(S), "places,", S.id.nunique(), "warnings,", S.day.nunique(), "days"); ds = sorted(S.day.unique())
    for k in ("E", "O", "N", "-", "warned", "?", "warm"): print(f"  {k}:", share(S.assign(y=S.kind == k), "y", ds))
