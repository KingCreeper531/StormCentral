"""Days, blocks and downloads (PLAN.md).  python get.py <folder> <folder of the first count> days | iem | glm | hrrr
Iowa State one request at a time with a pause, Amazon's open data 4 at a time."""
import gzip
import io
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../storm-over-you"))
import importlib.util

spec = importlib.util.spec_from_file_location("first", os.path.join(os.path.dirname(os.path.abspath(__file__)), "../storm-over-you/get.py"))
first = importlib.util.module_from_spec(spec)
spec.loader.exec_module(first)
SEED, IEM = 20261229, first.IEM
BLOCK, WARM, AFTER = 120, 90, 90  # minutes: the block, the looks before it, and until 30 after the latest arrival


def days(F, G):
    old = pd.DataFrame(json.load(open(f"{G}/moments.json")))
    r, out = np.random.default_rng(SEED), []
    learn = sorted(set(old[(old.half == "choose") & ~old.named].day))
    used = set(old[old.half == "test"].day)
    test = []
    for m in range(1, 13):
        d = [f"{x:%Y-%m-%d}" for x in pd.date_range(f"2026-{m:02d}-01", periods=pd.Period(f"2026-{m:02d}").days_in_month) if x <= pd.Timestamp("2026-12-22")]
        d = [x for x in d if x not in used]
        test += sorted(r.choice(d, min(len(d), 12 if m in (11, 12, 1, 2, 3) else 8), replace=False))
    for half, ds in (("learn", learn), ("test", test)):
        out += [dict(half=half, named=False, day=str(d), t=f"{pd.Timestamp(str(d)) + pd.Timedelta(minutes=int(r.integers(2, 88)) * 15):%Y-%m-%dT%H:%M}") for d in ds]
        for d in sorted(set(old[old.named & (old.half == ("choose" if half == "learn" else "test"))].day)):
            out += [dict(half=half, named=True, day=d, t=f"{d}T{h:02d}:00") for h in (6, 18)]
    json.dump(out, open(f"{F}/blocks.json", "w"), indent=0)
    print(pd.DataFrame(out).groupby(["half", "named"]).day.nunique().to_dict())


def iem(F, G):
    """Storms and official reports of whole days. Days that the first count has aren't fetched again."""
    B = json.load(open(f"{F}/blocks.json"))
    os.makedirs(f"{F}/lsr", exist_ok=True)
    for d in sorted({b["day"] for b in B}, key=lambda d: (d >= "2026", d)):
        p = f"{G}/attr/{d}.csv.gz"
        if not os.path.exists(p):
            a, z = pd.Timestamp(d) - pd.Timedelta(hours=1), pd.Timestamp(d) + pd.Timedelta(days=1)
            x = first.ask(f"{IEM}/cgi-bin/request/gis/nexrad_storm_attrs.py?fmt=csv&sts={a:%Y-%m-%dT%H:%M}Z&ets={z:%Y-%m-%dT%H:%M}Z")
            with gzip.open(p, "wb") as f:
                f.write(x)
            time.sleep(4)
        p = f"{F}/lsr/{d}.json"
        if not os.path.exists(p):
            a, z = pd.Timestamp(d) - pd.Timedelta(hours=1), pd.Timestamp(d) + pd.Timedelta(hours=28)
            open(p, "wb").write(first.ask(f"{IEM}/geojson/lsr.geojson?sts={a:%Y%m%d%H%M}&ets={z:%Y%m%d%H%M}"))
            time.sleep(4)
    print("storms and reports done", flush=True)


def airports(F, G, half):
    """Reports of the airports within 10 miles of the cases' places, for each block's time."""
    W = json.load(open(f"{F}/way-{half}.json"))
    S, P = pd.read_csv(f"{G}/airports.csv"), np.array(W["places"])
    os.makedirs(f"{F}/asos", exist_ok=True)
    by = {}
    for b in W["blocks"]:
        x = by.setdefault(b["day"], dict(t=[], s=set()))
        x["t"].append(pd.Timestamp(b["t"]))
        for i in {c["i"] for k in ("told", "lines") for c in b[k]}:
            d = 111.195 * np.hypot(S.lat - P[i][0], (S.lon - P[i][1]) * np.cos(np.radians(P[i][0])))
            x["s"] |= set(S.station[d <= 16.1])
    for d, x in sorted(by.items()):
        p = f"{F}/asos/{d}.csv.gz"
        if os.path.exists(p):
            continue
        a, z = min(x["t"]) - pd.Timedelta(minutes=80), max(x["t"]) + pd.Timedelta(minutes=BLOCK + AFTER)
        parts, s = [], sorted(x["s"])
        for k in range(0, len(s), 300):
            parts.append(first.ask(f"{IEM}/cgi-bin/request/asos.py?" + "&".join(f"station={q}" for q in s[k:k + 300]) + f"&data=tmpf&data=wxcodes&sts={a:%Y-%m-%dT%H:%M}Z&ets={z:%Y-%m-%dT%H:%M}Z&tz=Etc/UTC&format=onlycomma&latlon=yes&missing=empty&trace=empty&report_type=3&report_type=4").decode())
            time.sleep(5)
        head = "station,valid,lon,lat,tmpf,wxcodes\n"
        with gzip.open(p + ".part", "wt") as f:
            f.write(head + "".join(q.split("\n", 1)[1] for q in parts if "\n" in q))
        os.replace(p + ".part", p)
    print("airports", half, "done", flush=True)


def flashes(F, b):
    """All good flashes from 15 minutes before the block to 30 minutes after its latest arrival: lat, lon, minutes from the block's beginning."""
    import h5py
    t = pd.Timestamp(b["t"])
    path = f"{F}/glm/{t:%Y%m%d%H%M}.npz"
    if os.path.exists(path):
        return
    a, z = t - pd.Timedelta(minutes=20), t + pd.Timedelta(minutes=BLOCK + AFTER)
    got, files, mins = [], 0, {False: set(), True: set()}
    for sat, west in (("goes16", False), ("goes17", True)) if t.year < 2023 else (("goes19", False), ("goes18", True)):
        base = f"https://noaa-{sat}.s3.amazonaws.com"
        for h in pd.date_range(a.floor("h"), z, freq="h"):
            for key in re.findall(r"<Key>([^<]+)", first.ask(f"{base}/?list-type=2&prefix=GLM-L2-LCFA/{h:%Y/%j/%H}/").decode()):
                s = pd.to_datetime(re.search(r"_s(\d{13})", key)[1], format="%Y%j%H%M%S")
                if not a <= s < z:
                    continue
                try:
                    with h5py.File(io.BytesIO(first.ask(f"{base}/{key}")), "r") as f:
                        la, lo, q = f["flash_lat"][:], f["flash_lon"][:], f["flash_quality_flag"][:]
                except OSError:
                    continue
                files += 1
                m = (s - t).total_seconds() / 60
                mins[west].add(int(m // 5))
                k = (q == 0) & ((lo < -106) == west) & (la > 22) & (la < 52)
                got.append(np.column_stack([la[k], lo[k], np.full(k.sum(), m)]))
    np.savez_compressed(path + ".part.npz", f=np.vstack(got).astype(np.float32) if got else np.zeros((0, 3), np.float32), files=files, east=sorted(mins[False]), west=sorted(mins[True]))
    os.replace(path + ".part.npz", path)


if __name__ == "__main__":
    F, G, what = sys.argv[1:4]
    if what == "days":
        days(F, G)
    elif what == "iem":
        iem(F, G)
    elif what == "airports":
        airports(F, G, sys.argv[4])
    else:
        os.makedirs(f"{F}/{what}", exist_ok=True)
        B = json.load(open(f"{F}/blocks.json"))
        # the middle of the block's hour is near enough for the ground
        todo = B if what == "glm" else [dict(t=f"{(pd.Timestamp(b['t']) + pd.Timedelta(minutes=k)):%Y-%m-%dT%H:%M}") for b in B for k in (0, 60, 120)]
        bad = []

        def go(b):
            try:
                (flashes if what == "glm" else first.hrrr)(F, b)
            except Exception as e:
                bad.append((b["t"], repr(e)[:100]))
        with ThreadPoolExecutor(4) as p:
            list(p.map(go, todo))
        print(what, "done;", len(bad), "failed", bad[:10])
