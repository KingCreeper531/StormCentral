"""Days, moments and downloads (RULE.md): `get.py <folder> days|iem|hrrr|radar|glm|asos`. Iowa State one request at a time with a pause, Amazon's open data 4 at a time. What is there isn't asked again."""
import gzip, io, json, os, re, sys, threading, time, zipfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np, pandas as pd, requests
SEED, IEM, HEAD = 20261230, "https://mesonet.agron.iastate.edu", {"User-Agent": "weather-page-test"}
WINTERS = (2019, 2020, 2021)
own = threading.local()
def ask(url, head=None, tries=4):
    if not hasattr(own, "s"): own.s = requests.Session()
    for k in range(tries):
        try:
            r = own.s.get(url, headers={**HEAD, **(head or {})}, timeout=200)
            if r.status_code == 429: time.sleep(max(90, int(r.headers.get("Retry-After", 0) or 0)))
            if r.status_code == 404: raise FileNotFoundError(url)
            r.raise_for_status(); return r.content
        except FileNotFoundError: raise
        except Exception:
            if k == tries - 1: raise
            time.sleep(5 * 2 ** k)
def earlier():
    """The days of the first count (storm-over-you/get.py, its lot drawn again); the second took its days from them."""
    r, out = np.random.default_rng(20261228), set()
    named = ["2021-02-15", "2022-01-03", "2022-01-16", "2022-02-03", "2022-11-18", "2022-12-23"]
    for m in range(1, 13):
        d = [x for y in (2021, 2022) for x in pd.date_range(f"{y}-{m:02d}-01", periods=pd.Period(f"{y}-{m:02d}").days_in_month) if x != pd.Timestamp("2022-01-17") and f"{x:%Y-%m-%d}" not in named]
        for x in sorted(r.choice(len(d), 12 if m in (11, 12, 1, 2, 3) else 8, replace=False)):
            out.add(f"{d[x]:%Y-%m-%d}")
            for part in (0, 720): r.integers(0, 720)
    return out | set(named)
def shapes(F, kind):
    """Warnings of one kind with every change of their area: from, to, sent, number, area."""
    import shapefile, shapely
    o = []
    for y in range(2019, 2023):
        z = zipfile.ZipFile(f"{F}/warn/{kind}_{y}.zip"); n = [x[:-4] for x in z.namelist() if x.endswith(".shp")][0]
        r = shapefile.Reader(**{e: io.BytesIO(z.read(f"{n}.{e}")) for e in ("shp", "shx", "dbf")})
        o += [(x.record["POLY_BEG"], x.record["POLY_END"], x.record["ISSUED"], f'{x.record["WFO"]}{x.record["ETN"]}-{y}', shapely.geometry.shape(x.shape.__geo_interface__)) for x in r.iterShapeRecords() if x.record["GTYPE"] == "P" and x.shape.points]
    w = pd.DataFrame(o, columns=["a", "b", "sent", "id", "shape"])
    for c in ("a", "b", "sent"): w[c] = pd.to_datetime(w[c], format="%Y%m%d%H%M")
    w["shape"] = shapely.make_valid(w["shape"].to_numpy()); return w[w.b > w.a].reset_index(drop=True)
def warn(F):
    os.makedirs(f"{F}/warn", exist_ok=True)
    for k in ("TO", "SV", "FF", "SQ"):
        for y in range(2019, 2023):
            p = f"{F}/warn/{k}_{y}.zip"
            if os.path.exists(p): continue
            b = ask(f"{IEM}/cgi-bin/request/gis/watchwarn.py?accept=shapefile&addsvs=1&limitps=1&limit1=1&phenomena={k}&significance=W&sts={y}-01-01T00:00Z&ets={y + 1}-01-01T00:00Z"); open(p, "wb").write(b); time.sleep(5)
def days(F):
    r, used, out = np.random.default_rng(SEED), earlier(), []
    all_ = [d for w in WINTERS for d in pd.date_range(f"{w}-11-01", f"{w + 1}-03-31") if f"{d:%Y-%m-%d}" not in used]
    for k in sorted(r.choice(len(all_), 100, replace=False)):
        for part in range(3): out.append(dict(part="lot", t=f"{all_[k] + pd.Timedelta(minutes=int(480 * part + r.integers(0, 480))):%Y-%m-%dT%H:%M}"))
    q = shapes(F, "SQ"); q = q.sort_values("a").drop_duplicates("id"); q["day"] = q.sent.dt.strftime("%Y-%m-%d")
    inside = q.sent.map(lambda t: any(pd.Timestamp(f"{w}-11-01") <= t < pd.Timestamp(f"{w + 1}-04-01") for w in WINTERS)); q = q[inside & ~q.day.isin(used)]
    ds = sorted(q.day.unique()); print(len(all_), "days to draw from;", len(q), "squall warnings on", len(ds), "days")
    for d in sorted(r.choice(ds, min(40, len(ds)), replace=False)):
        s = q[q.day == d]
        for i in sorted(r.choice(len(s), min(5, len(s)), replace=False)): out.append(dict(part="squall", t=f"{s.sent.iloc[i] - pd.Timedelta(minutes=20):%Y-%m-%dT%H:%M}", id=s.id.iloc[i]))
    json.dump(out, open(f"{F}/moments.json", "w"), indent=0); print(len(out), "moments,", len({m["t"][:10] for m in out}), "days")
def rest(F):
    """All other days of the three winters (RULE.md, after the first 100)."""
    M, used, r = json.load(open(f"{F}/moments.json")), earlier(), np.random.default_rng(SEED + 1)
    if any(m["part"] == "rest" for m in M): return
    have = {m["t"][:10] for m in M if m["part"] == "lot"}
    all_ = [d for w in WINTERS for d in pd.date_range(f"{w}-11-01", f"{w + 1}-03-31") if f"{d:%Y-%m-%d}" not in used | have]
    M += [dict(part="rest", t=f"{d + pd.Timedelta(minutes=int(480 * k + r.integers(0, 480))):%Y-%m-%dT%H:%M}") for d in all_ for k in range(3)]
    json.dump(M, open(f"{F}/moments.json", "w"), indent=0); print(len(all_), "days more,", len(M), "moments")
def iem(F, M):
    os.makedirs(f"{F}/attr", exist_ok=True)
    for d in sorted({f"{pd.Timestamp(m['t']) - pd.Timedelta(minutes=k):%Y-%m-%d}" for m in M for k in (0, 60)}):
        p = f"{F}/attr/{d}.csv.gz"
        if os.path.exists(p): continue
        a = pd.Timestamp(d); b = ask(f"{IEM}/cgi-bin/request/gis/nexrad_storm_attrs.py?fmt=csv&sts={a:%Y-%m-%dT%H:%M}Z&ets={a + pd.Timedelta(days=1):%Y-%m-%dT%H:%M}Z")
        with gzip.open(p + ".part", "wb") as f: f.write(b)
        os.replace(p + ".part", p); time.sleep(4)
def radar(F, t):
    """NOAA's national picture (MRMS), the newest at that moment."""
    t = pd.Timestamp(t); p = f"{F}/mrms/{t:%Y%m%d%H%M}.gz"
    if os.path.exists(p) or t < pd.Timestamp("2020-10-15"): return
    base = "https://noaa-mrms-pds.s3.amazonaws.com"; keys = []
    for d in sorted({f"{t - pd.Timedelta(minutes=6):%Y%m%d}", f"{t:%Y%m%d}"}):
        pre = f"CONUS/MergedReflectivityQCComposite_00.50/{d}/MRMS_MergedReflectivityQCComposite_00.50_{d}-"
        for h in sorted({f"{x:%H}" for x in (t - pd.Timedelta(minutes=6), t) if f"{x:%Y%m%d}" == d}): keys += re.findall(r"<Key>([^<]+)", ask(f"{base}/?list-type=2&prefix={pre}{h}").decode())
    at = {k: pd.to_datetime(re.search(r"_(\d{8}-\d{6})\.", k)[1], format="%Y%m%d-%H%M%S") for k in keys}; ok = [k for k, x in at.items() if t - pd.Timedelta(minutes=6) <= x <= t]
    if not ok: raise FileNotFoundError("no picture")
    b = ask(f"{base}/{max(ok, key=at.get)}"); open(p + ".part", "wb").write(b); os.replace(p + ".part", p)
def asos(F):
    """Reports of the airports asked for (asos-needed.json: day > stations), from an hour before the day on."""
    os.makedirs(f"{F}/asos", exist_ok=True)
    for d, st in sorted(json.load(open(f"{F}/asos-needed.json")).items()):
        p = f"{F}/asos/{d}.csv"
        if os.path.exists(p): continue
        a, out = pd.Timestamp(d), []
        for k in range(0, len(st), 200):
            u = f"{IEM}/cgi-bin/request/asos.py?data=metar" + "".join(f"&station={s}" for s in st[k:k + 200]) + f"&sts={a - pd.Timedelta(minutes=65):%Y-%m-%dT%H:%M}Z&ets={a + pd.Timedelta(days=1):%Y-%m-%dT%H:%M}Z&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&report_type=3&report_type=4"
            x = ask(u).decode(); out.append(x if not out else x.split("\n", 1)[1]); time.sleep(20)
        open(p + ".part", "w").write("".join(out)); os.replace(p + ".part", p)
def hrrr(F, t):
    t = pd.Timestamp(t).round("h"); p = f"{F}/hrrr/{t:%Y%m%d%H}.grib2"
    if os.path.exists(p): return
    base = f"https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{t:%Y%m%d}/conus/hrrr.t{t:%H}z.wrfsfcf00.grib2"
    idx = ask(base + ".idx").decode().strip().split("\n"); at = [int(x.split(":")[1]) for x in idx]; i = next(i for i, x in enumerate(idx) if ":TMP:2 m above" in x)
    open(p + ".part", "wb").write(ask(base, {"Range": f"bytes={at[i]}-{at[i + 1] - 1}"})); os.replace(p + ".part", p)
def glm(F, job):
    """The flashes of the 15 minutes before, of the satellites that are needed: lat, lon."""
    import h5py
    t, west = job; t = pd.Timestamp(t); p = f"{F}/glm/{t:%Y%m%d%H%M}-{'west' if west else 'east'}.npz"
    if os.path.exists(p): return
    a, got, n = t - pd.Timedelta(minutes=15), [], 0; base = f"https://noaa-{'goes17' if west else 'goes16'}.s3.amazonaws.com"
    for h in pd.date_range(a.floor("h"), t, freq="h"):
        for key in re.findall(r"<Key>([^<]+)", ask(f"{base}/?list-type=2&prefix=GLM-L2-LCFA/{h:%Y/%j/%H}/").decode()):
            s = pd.to_datetime(re.search(r"_s(\d{13})", key)[1], format="%Y%j%H%M%S")
            if not a <= s < t: continue
            try:
                with h5py.File(io.BytesIO(ask(f"{base}/{key}")), "r") as f: la, lo, q = f["flash_lat"][:], f["flash_lon"][:], f["flash_quality_flag"][:]
            except OSError: continue
            n += 1; got.append(np.column_stack([la, lo])[q == 0])
    np.savez_compressed(p + ".part.npz", f=np.vstack(got).astype(np.float32) if got else np.zeros((0, 2), np.float32), files=n); os.replace(p + ".part.npz", p)
def many(f, F, todo):
    bad = []
    def go(x):
        try: f(F, x)
        except Exception as e: bad.append((x, repr(e)[:90]))
    with ThreadPoolExecutor(4) as p: list(p.map(go, todo))
    print(f.__name__, len(todo), "asked;", len(bad), "failed", bad[:5], flush=True)
if __name__ == "__main__":
    F, what = sys.argv[1:3]
    if what in ("days", "rest"): (warn(F), days(F)) if what == "days" else rest(F); sys.exit()
    M = json.load(open(f"{F}/moments.json"))
    if what == "iem": iem(F, M)
    elif what == "radar": os.makedirs(f"{F}/mrms", exist_ok=True); many(radar, F, sorted({m["t"] for m in M}))
    elif what == "asos": asos(F)
    elif what == "hrrr": os.makedirs(f"{F}/hrrr", exist_ok=True); many(hrrr, F, sorted({f"{pd.Timestamp(m['t']).round('h')}" for m in M}))
    elif what == "glm": os.makedirs(f"{F}/glm", exist_ok=True); many(glm, F, [tuple(x) for x in json.load(open(f"{F}/glm-needed.json"))])
    print(what, "done", flush=True)
