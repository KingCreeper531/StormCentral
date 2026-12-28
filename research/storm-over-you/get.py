"""
Days, moments and downloads (PLAN.md).  python get.py <folder> days | iem | glm | hrrr
Iowa State: one file at a time with a pause. Amazon's open data: at most 4 at a time. What is there isn't fetched again.
"""
import gzip
import io
import json
import os
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd
import requests

SEED = 20261228
IEM = "https://mesonet.agron.iastate.edu"
NAMED = dict(choose=["2021-02-15", "2022-01-03", "2022-01-16", "2022-02-03", "2022-11-18", "2022-12-23"], test=["2026-01-24", "2026-01-25", "2026-01-26"])


OPEN = threading.local()  # each thread keeps its connection to a host


def ask(url, tries=4, head=None):
    if not hasattr(OPEN, "s"):
        OPEN.s = requests.Session()
    for k in range(tries):
        try:
            r = OPEN.s.get(url, headers=head or {}, timeout=200)
            if r.status_code == 429:  # asked too often: wait as long as they say
                time.sleep(max(60, int(r.headers.get("Retry-After", 0) or 0)))
            if r.status_code == 404:
                raise FileNotFoundError(url)
            r.raise_for_status()
            return r.content
        except FileNotFoundError:
            raise
        except Exception:
            if k == tries - 1:
                raise
            time.sleep(3 * 2 ** k)


def days(F):
    r, out = np.random.default_rng(SEED), []
    for half, years in (("choose", (2021, 2022)), ("test", (2026,))):
        for m in range(1, 13):
            d = [x for y in years for x in pd.date_range(f"{y}-{m:02d}-01", periods=pd.Period(f"{y}-{m:02d}").days_in_month) if x <= pd.Timestamp("2026-12-22") and x != pd.Timestamp("2022-01-17") and x.strftime("%Y-%m-%d") not in NAMED[half]]
            for x in sorted(r.choice(len(d), 12 if m in (11, 12, 1, 2, 3) else 8, replace=False)):
                for part in (0, 720):
                    out.append(dict(half=half, named=False, day=d[x].strftime("%Y-%m-%d"), t=(d[x] + pd.Timedelta(minutes=int(part + r.integers(0, 720)))).strftime("%Y-%m-%dT%H:%M")))
        out += [dict(half=half, named=True, day=x, t=f"{x}T{h:02d}:00") for x in NAMED[half] for h in (0, 6, 12, 18)]
    json.dump(out, open(f"{F}/moments.json", "w"), indent=0)
    print(len(out), "moments", pd.DataFrame(out).groupby(["half", "named"]).day.nunique().to_dict())


def iem(F, tornado_days):
    """The radars' storms of whole days, the airports' reports, the official storm warnings."""
    M = pd.DataFrame(json.load(open(f"{F}/moments.json")))
    os.makedirs(f"{F}/attr", exist_ok=True), os.makedirs(f"{F}/asos", exist_ok=True)

    def one(path, url):
        if os.path.exists(path):
            return
        b = ask(url)
        with gzip.open(path + ".part", "wb") as f:
            f.write(b)
        os.replace(path + ".part", path)
        time.sleep(1)
    day = sorted(set(M.day))
    for d in sorted(set(day) | set(tornado_days)):
        # from an hour before, so that the first minutes have their storms
        a, b = pd.Timestamp(d) - pd.Timedelta(hours=1), pd.Timestamp(d) + pd.Timedelta(days=1)
        one(f"{F}/attr/{d}.csv.gz", f"{IEM}/cgi-bin/request/gis/nexrad_storm_attrs.py?fmt=csv&sts={a:%Y-%m-%dT%H:%M}Z&ets={b:%Y-%m-%dT%H:%M}Z")
    print("storms done", flush=True)
    os.makedirs(f"{F}/warn", exist_ok=True)
    for y in (2021, 2022, 2026):
        for p in ("TO", "SV"):
            if not os.path.exists(f"{F}/warn/{p}_{y}.zip"):
                end = "2026-12-23" if y == 2026 else f"{y + 1}-01-01"
                b = ask(f"{IEM}/cgi-bin/request/gis/watchwarn.py?accept=shapefile&addsvs=1&limitps=1&limit1=1&phenomena={p}&significance=W&sts={y}-01-01T00:00Z&ets={end}T00:00Z")
                open(f"{F}/warn/{p}_{y}.zip", "wb").write(b)
                time.sleep(1)
    print("warnings done", flush=True)


def airports(F, half):
    """Reports of the airports with a storm of the list over them that day (PLAN.md: October to April and the named days)."""
    import airports as A
    import replay as R
    R.F = F
    M = pd.DataFrame(json.load(open(f"{F}/moments.json")))
    S = pd.read_csv(f"{F}/airports.csv")
    M = M[(M.half == half) & (M.named | pd.to_datetime(M.day).dt.month.isin([10, 11, 12, 1, 2, 3, 4]))]
    for d in sorted(set(M.day)):
        path = f"{F}/asos/{d}.csv.gz"
        if os.path.exists(path):
            continue
        q, scans = A.storms(d)
        near = set()
        for t in pd.date_range(d, periods=96, freq="15min"):
            for r in A.now(q, scans, t).itertuples():
                near |= set(S.station[R.far(S.lat.to_numpy(), S.lon.to_numpy(), r.lat, r.lon) <= 5])
        b = b""
        if near:
            a, z = pd.Timestamp(d) - pd.Timedelta(minutes=90), pd.Timestamp(d) + pd.Timedelta(minutes=1470)
            b = ask(f"{IEM}/cgi-bin/request/asos.py?" + "&".join(f"station={s}" for s in sorted(near)) + f"&data=tmpf&data=wxcodes&sts={a:%Y-%m-%dT%H:%M}Z&ets={z:%Y-%m-%dT%H:%M}Z&tz=Etc/UTC&format=onlycomma&latlon=yes&missing=empty&trace=empty&report_type=3&report_type=4")
        with gzip.open(path, "wb") as f:
            f.write(b or b"station,valid,lon,lat,tmpf,wxcodes\n")
        time.sleep(5)
    print("airports done", flush=True)


def flashes(F, m):
    """The satellites' flashes from 15 minutes before to 30 after, each satellite on its side of 106 W."""
    import h5py
    t = pd.Timestamp(m["t"])
    path = f"{F}/glm/{t:%Y%m%d%H%M}.npz"
    if os.path.exists(path):
        return
    a, b, got = t - pd.Timedelta(minutes=15), t + pd.Timedelta(minutes=30), []
    files = 0
    for sat, west in ((("goes16", False), ("goes17" if t.year < 2023 else "goes18", True)) if t.year < 2025 else (("goes19", False), ("goes18", True))):
        base = f"https://noaa-{sat}.s3.amazonaws.com"
        for h in pd.date_range(a.floor("h"), b, freq="h"):
            for key in re.findall(r"<Key>([^<]+)", ask(f"{base}/?list-type=2&prefix=GLM-L2-LCFA/{h:%Y/%j/%H}/").decode()):
                s = pd.to_datetime(re.search(r"_s(\d{13})", key)[1], format="%Y%j%H%M%S")
                if not a <= s < b:
                    continue
                try:
                    with h5py.File(io.BytesIO(ask(f"{base}/{key}")), "r") as f:
                        la, lo, q = f["flash_lat"][:], f["flash_lon"][:], f["flash_quality_flag"][:]
                except OSError:
                    continue  # a broken file
                files += 1
                k = (q == 0) & ((lo < -106) == west) & (la > 22) & (la < 52)
                got.append(np.column_stack([la[k], lo[k], np.full(k.sum(), (s - t).total_seconds() / 60)]))
    np.savez_compressed(path, f=np.vstack(got).astype(np.float32) if got else np.zeros((0, 3), np.float32), files=files)


def hrrr(F, m):
    """Temperature at 2 m, height of the freezing level and of the ground, the analysis of the nearest hour."""
    t = pd.Timestamp(m["t"]).round("h")
    path = f"{F}/hrrr/{t:%Y%m%d%H}.grib2"
    if os.path.exists(path):
        return
    base = f"https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{t:%Y%m%d}/conus/hrrr.t{t:%H}z.wrfsfcf00.grib2"
    idx = ask(base + ".idx").decode().strip().split("\n")
    at = [int(x.split(":")[1]) for x in idx]
    out = b""
    for w in (":TMP:2 m above", ":HGT:0C isotherm", ":HGT:surface"):
        i = next(i for i, x in enumerate(idx) if w in x)
        out += ask(base, head={"Range": f"bytes={at[i]}-{at[i + 1] - 1}"})
    open(path, "wb").write(out)


if __name__ == "__main__":
    F, what = sys.argv[1:3]
    if what == "days":
        days(F)
    elif what == "iem":
        iem(F, json.load(open(f"{F}/tornado-days.json")))
    elif what == "airports":
        airports(F, sys.argv[3])
    else:
        os.makedirs(f"{F}/{what}", exist_ok=True)
        M = json.load(open(f"{F}/moments.json"))
        bad = []

        def go(m):
            try:
                (flashes if what == "glm" else hrrr)(F, m)
            except Exception as e:
                bad.append((m["t"], repr(e)[:100]))
        with ThreadPoolExecutor(4) as p:
            list(p.map(go, M))
        print(what, "done;", len(bad), "failed", bad[:10])
