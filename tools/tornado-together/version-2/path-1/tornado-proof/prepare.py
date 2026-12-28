"""
Everything the judge needs for some days: tornadoes, and what ProbTor, TVS and the warnings said.

  python prepare.py <work> <days.txt> [processes]      days as 2021-05-17, one a line; what's there already is kept

A day runs from 12 to 12 UTC. Storm lists come from one server, one day per request with a pause: about 10 days a minute.
"""
import datetime as dt
import glob
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tornado-look"))
import probsevere  # noqa: E402
import proof_draw  # noqa: E402
import radar  # noqa: E402
import run  # noqa: E402
import storms  # noqa: E402
import truth  # noqa: E402

UTC = dt.timezone.utc
LIST_S = 7.5 * 60  # the storm list gives the scan's start without its seconds; 7 minutes is the slow end of its delay
LOWEST = 2  # ProbTor below this (%) isn't kept
NEAR_KM = 10
LISTED_S = 20 * 60  # so long after its last listed scan could be read a storm still counts as listed
# 2: ProbTor at listed storms only from when the list could be read. 3: ProbSevere files that came more than 30 minutes late
# count from then; before, they were taken for later copies and counted 2 minutes after their time.
VERSION = 3
COPIED_UNTIL = dt.datetime(2023, 3, 22, tzinfo=UTC).timestamp()  # older files were copied into the archive, their upload time is lost
# The only free days since then with such late files (UTC dates): elsewhere tables of version 2 are the same.
LATE = {"2023-05-24", "2024-03-19", "2025-06-27", "2025-10-20"}
IOWA = "https://mesonet.agron.iastate.edu/cgi-bin/request/gis"
EVENTS = "https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/"
COLUMNS = ["source", "t", "lat", "lon", "east", "north", "score", "id"]


def download(url, path, starts):
    import requests

    for k in range(6):
        try:
            r = requests.get(url, timeout=600)
            if r.status_code == 200 and r.content.startswith(starts):
                with open(path + ".part", "wb") as f:
                    f.write(r.content)
                os.rename(path + ".part", path)
                return
            why = f"{r.status_code} {r.text[:80]!r}"
        except requests.RequestException as e:
            why = type(e).__name__
        time.sleep(10 * (k + 1))
    raise RuntimeError(f"{url}: {why}")


def sources(work, days):
    """Storm Events, reports for the months it doesn't have yet, warnings."""
    import requests

    for f in ("events", "warn", "cells", "st", "said"):
        os.makedirs(f"{work}/{f}", exist_ok=True)
    years = sorted({int(d[:4]) for d in days} | {int(d[:4]) + (d[5:] == "12-31") for d in days})
    listing = None
    for y in years:
        if not glob.glob(f"{work}/events/*_d{y}_*.csv.gz"):
            listing = listing or requests.get(EVENTS, timeout=120).text
            name = max(re.findall(rf"StormEvents_details-ftp_v1\.0_d{y}_c\d+\.csv\.gz", listing), default=None)
            if name:
                download(EVENTS + name, f"{work}/events/{name}", b"\x1f\x8b")
        for half, a, b in (("a", f"{y}-01-01", f"{y}-07-01"), ("b", f"{y}-07-01", f"{y + 1}-01-01")):
            if not os.path.exists(f"{work}/warn/{y}{half}.zip"):
                time.sleep(2)
                download(f"{IOWA}/watchwarn.py?accept=shapefile&sts={a}T00:00Z&ets={b}T00:00Z&limitps=yes&phenomena=TO&significance=W&limit1=yes", f"{work}/warn/{y}{half}.zip", b"PK")
    if max(days) >= "2026-08-01" and not os.path.exists(f"{work}/reports.csv"):
        download(f"{IOWA}/lsr.py?wfo=ALL&sts=2026-08-01T00:00Z&ets={dt.datetime.now(UTC):%Y-%m-%d}T00:00Z&type=TORNADO&fmt=csv", f"{work}/reports.csv", b"VALID")


def probsevere_files(day):
    """[(valid time, upload time, key)] of a UTC day."""
    out = []
    for k, up, _ in radar.listing(probsevere.BUCKET, f"ProbSevere/{day:%Y%m%d}/"):
        m = re.search(r"PROBSEVERE_(\d{8}_\d{6})\.json$", k)
        if m:
            t = dt.datetime.strptime(m[1], "%Y%m%d_%H%M%S").replace(tzinfo=UTC).timestamp()
            real = t < up < t + (probsevere.REAL_WITHIN if t < COPIED_UNTIL else 86400)
            out.append((t, up if real else t + probsevere.USUAL_DELAY, k))
    return out


def tornadoes(work):
    """Storm Events; reports from the first month it doesn't have (2026 only)."""
    tor = truth.tornadoes(sorted(glob.glob(f"{work}/events/*.csv.gz")))
    if os.path.exists(f"{work}/reports.csv"):
        last = dt.datetime.fromtimestamp(max(q["t0"] for q in tor), UTC)
        tor += proof_draw.reports(f"{work}/reports.csv", dt.datetime(last.year + last.month // 12, last.month % 12 + 1, 1, tzinfo=UTC).timestamp())
    for q in tor:
        q["day"] = proof_draw.day_of(q["t0"])
    return sorted(tor, key=lambda q: q["t0"])


def warnings(work):
    war = {w["id"]: w for w in truth.warnings(sorted(glob.glob(f"{work}/warn/*.zip")))}
    return sorted(war.values(), key=lambda w: w["t0"])


def outlines(raw):
    """Each storm of a ProbSevere file: number, middle, motion (m/s), ProbTor, outline."""
    import orjson
    import shapely

    out = []
    for f in orjson.loads(raw)["features"]:
        g, p = f["geometry"], f["properties"]
        ring = np.asarray(g["coordinates"][0] if g["type"] == "Polygon" else max((x[0] for x in g["coordinates"]), key=len), float)[:, :2]
        c = shapely.Polygon(ring).centroid if len(ring) > 3 else None
        lon, lat = (c.x, c.y) if c is not None and not c.is_empty else ring.mean(0)
        try:
            east, north = float(p["MOTION_EAST"]), -float(p["MOTION_SOUTH"])
        except (KeyError, TypeError, ValueError):
            east = north = 0.0
        if abs(east) > 80 or abs(north) > 80:
            east = north = 0.0
        out.append((str(p["ID"]), lat, lon, east, north, float(f["models"]["probtor"]["PROB"]), ring))
    return out


def highest_near(found, lat, lon, km=NEAR_KM):
    """The highest ProbTor of the outlines within so many km of a place."""
    import shapely

    best, c = 0.0, np.cos(np.radians(lat))
    for *_, p, r in found:
        if p > best:
            x, y = (r[:, 0] - lon) * 111.195 * c, (r[:, 1] - lat) * 111.195
            if x.min() <= km and x.max() >= -km and y.min() <= km and y.max() >= -km and len(r) > 3 and shapely.Polygon(np.c_[x, y]).distance(shapely.Point(0, 0)) <= km:
                best = p
    return best


def at(s, t):
    """A listed storm's place and motion (m/s) at a time."""
    la, lo = s.place([t])
    i = max(0, np.searchsorted(s.t, t, side="right") - 1)
    return float(la[0]), float(lo[0]), 1000 * s.u[i], 1000 * s.v[i]


def as_listed(g, up):
    """A storm as the list showed it at a time: its last scan that could be read by then, or None. Nothing later is used."""
    i = np.searchsorted(g["t"] + LIST_S, up, side="right") - 1
    return None if i < 0 or up - (g["t"][i] + LIST_S) > LISTED_S else {k: float(v[i]) for k, v in g.items()}


def day(a):
    """One table for the day: who said what, when it could be seen, where, and how that storm moved."""
    work, d, war = a
    o = f"{work}/said/{d}.parquet"
    if os.path.exists(o):
        return d
    import shapely

    e, b = run.linked(work, d), run.begins(d)
    lo, hi = b - run.BEFORE, b + 86400 + run.AFTER
    st = {f"{d}/{k}": storms.Storm(g) for k, g in e.groupby("storm")}
    cells = {k: {c: g[c].to_numpy(float) for c in ("t", "lat", "lon", "u", "v")} for k, g in ((f"{d}/{k}", g) for k, g in e.groupby("storm"))}
    rows = []
    for x in e[e.tvs].itertuples():
        t = x.t + LIST_S
        la, lon = truth.moved(x.lat, x.lon, x.u * LIST_S, x.v * LIST_S)
        rows.append(("tvs", t, la, lon, 1000 * x.u, 1000 * x.v, 1.0, f"{d}/{x.storm}"))
    for w in war:
        if w["t1"] < lo or w["t0"] > hi:
            continue
        for k, s in st.items():
            t = np.arange(max(w["t0"], s.begin), min(w["t1"], s.end) + 1, 60)
            if len(t):
                la, lon = s.place(t)
                if shapely.contains_xy(w["area"], lon, la).any():
                    rows.append(("warnings", w["t0"], *at(s, w["t0"]), 1.0, f"{w['id']} {k}"))
    first = dt.date.fromisoformat(d)
    fs = [f for x in (first, first + dt.timedelta(days=1)) for f in probsevere_files(x)]
    there = sum(b <= t < b + 86400 for t, _, _ in fs) / 720
    fs = [f for f in fs if lo <= f[0] <= hi]
    broken = 0
    with ThreadPoolExecutor(12) as ex:
        for i in range(0, len(fs), 48):
            part = fs[i : i + 48]
            for (t, up, _), r in zip(part, ex.map(lambda f: radar.get(f"{probsevere.BUCKET}/{f[2]}"), part)):
                try:
                    found = outlines(r.content)
                except Exception:
                    broken += 1
                    continue
                rows += [("probtor", up, la, lon, u, v, p, n) for n, la, lon, u, v, p, _ in found if p >= LOWEST]
                for k, g in cells.items():
                    c = as_listed(g, up)
                    if c:
                        p = highest_near(found, *truth.moved(c["lat"], c["lon"], c["u"] * (t - c["t"]), c["v"] * (t - c["t"])))
                        if p >= LOWEST:
                            here = truth.moved(c["lat"], c["lon"], c["u"] * (up - c["t"]), c["v"] * (up - c["t"]))
                            rows.append(("probtor_listed", up, *here, 1000 * c["u"], 1000 * c["v"], p, k))
    q = pd.DataFrame(rows, columns=COLUMNS)
    q.attrs = {"probsevere_there": there, "broken": broken}
    q.to_parquet(o + ".part")
    json.dump({"version": VERSION, "probsevere_there": there, "broken": broken, "listed_storms": len(st)}, open(f"{work}/said/{d}.json", "w"))
    os.rename(o + ".part", o)
    return d


def made(work, d):
    f = f"{work}/said/{d}"
    if not (os.path.exists(f + ".parquet") and os.path.exists(f + ".json")):
        return False
    v = json.load(open(f + ".json")).get("version")
    return v == VERSION or v == 2 and not {d, str(dt.date.fromisoformat(d) + dt.timedelta(days=1))} & LATE


def main(work, days, processes=4):
    sources(work, days)
    war = warnings(work)
    todo = [d for d in days if not made(work, d)]
    for d in todo:
        # Tables of an older version are made again.
        if os.path.exists(f"{work}/said/{d}.parquet"):
            os.remove(f"{work}/said/{d}.parquet")
    with Pool(processes) as p:
        going = []
        for d in todo:
            for k in range(6):
                try:
                    run.cells(work, d)
                    break
                except Exception as e:
                    print(d, type(e).__name__, flush=True)
                    time.sleep(15 * (k + 1))
            going.append(p.apply_async(day, ((work, d, [w for w in war if w["t1"] > run.begins(d) - 7200 and w["t0"] < run.begins(d) + 93600]),)))
        for i, g in enumerate(going):
            print(i + 1, "/", len(todo), g.get(), flush=True)


if __name__ == "__main__":
    main(sys.argv[1], sorted(set(open(sys.argv[2]).read().split())), int(sys.argv[3]) if len(sys.argv) > 3 else 4)
