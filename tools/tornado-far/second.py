"""
Idea 5: path 1's network on the volumes of the second-nearest weather radar. The looking itself is tornado-look/v2/scan.py run.

  python second.py jobs <work> <days.txt> <folder of low.py> <out.json>
  python second.py join <work> <days.txt> <folder of scan.py's looks>,<jobs.json> <out.parquet>      only looks of the list count
  python second.py join-extra …                                                                  the same for extra.py's looks (idea 6)
"""
import base64
import glob
import json
import os
import re
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

import base as B
import netjoin
import scan
from compare import nearest
from jobs import KDP, VELOCITY
from count import UTC, dt


LOWEST = 0.03  # as in extra.py


def day_jobs(a):
    """The volumes of the second-nearest radar among those with a look in the 12 minutes around, from low.py's looks."""
    day, f, g = a
    x = pd.read_parquet(f)
    x = x.assign(sure=g.second.reindex(x.row).to_numpy() >= LOWEST)
    x = x[(x.kind == "w") & (x.seen > 0) & (x.km <= scan.MOST_KM)].sort_values("start")
    fs, js = scan.Files(), {}
    for storm, g in x.groupby("storm"):
        start, km, site = g.start.to_numpy(float), g.km.to_numpy(float), g.site.to_numpy()
        for i in np.flatnonzero(g.sure.to_numpy()):
            near = (start >= start[i] - 720) & (start <= start[i])
            closest = {s: km[near & (site == s)][-1] for s in set(site[near])}
            if sorted(closest, key=closest.get).index(site[i]) != 1:
                continue
            q, s = int(start[i]), site[i]
            v = fs.volumes(s, dt.datetime.fromtimestamp(q, UTC).date())
            at = min(v, key=lambda k: abs(k - q), default=None)
            if at is None or abs(at - q) > 30:
                continue  # an extra low scan, not a volume's first
            key = v[at]
            if key not in js:
                d = dt.datetime.fromtimestamp(at, UTC).date()
                kdp, vel = ([nearest(fs.level3(s, c, d, len(v)), at) for c in which] for which in (KDP, VELOCITY))
                kdp = [k if k and k[1] - at <= 300 else None for k in kdp]
                js[key] = {"key": key, "start": at, "day": day, "kdp": [k and k[0] for k in kdp], "vel": [k and k[0] for k in vel], "up": max([float(at)] + [k[1] for k in (*kdp, *vel) if k]), "cells": []}
            az, far = float(g.az.iat[i]), km[i]
            if not any(np.hypot(c[2] / 1000 - far, np.radians((c[1] - az + 180) % 360 - 180) * far) < 8 for c in js[key]["cells"]):
                js[key]["cells"].append([int(storm), round(az, 1), int(round(far * 1000)), 10.0])
    return [j for j in js.values() if all(j["vel"])]


def join(work, days, folder, o, p="s"):
    """The maps read at each row's place, as netjoin.py does; a look counts from its files and its last ray plus 15 seconds, the row's own 40 seconds are the calculation."""
    d, _ = B.storms(work)
    ls = {}
    folder, _, listed = folder.partition(",")
    on = {(j["key"], c[0], c[1]) for f in listed.split("+") for j in json.load(open(f)) for c in j["cells"]}
    for f in glob.glob(f"{folder}/*.jsonl"):
        for l in open(f):
            r = json.loads(l)
            for q in r.get("looks", []):
                if (r["key"], q[0], q[1]) not in on:
                    continue
                ls.setdefault(r["day"], []).append((max(r["up"], r["end"] + netjoin.PIECE_S), r["start"], re.search(r"/K(\w{3})/", r["key"])[1], q[1], q[2] / 1000, q[3], np.frombuffer(base64.b64decode(q[7]), "<f2").reshape(8, 15), None, None))
    out = []
    with tempfile.TemporaryDirectory() as tmp:
        for day in days:
            g = d[d.day == day]
            if day not in ls or not len(g):
                continue
            cols = {"_track": g.storm.to_numpy(), "_up": g.t.to_numpy(float) - 40, "_lat": g.lat.to_numpy(float), "_lon": g.lon.to_numpy(float), "_east": g.east.to_numpy(float), "_north": g.north.to_numpy(float)}
            pq.write_table(pa.table(cols).replace_schema_metadata({b"hits": b"\x80\x04}\x94.", b"there": b"1"}), f"{tmp}/{day}.parquet")
            netjoin.one((day, ls[day], tmp, tmp))
            z = np.load(f"{tmp}/{day}.npz")
            out.append(pd.DataFrame({f"{p}_net": z["n_here"], f"{p}_net30": z["n_max30"], f"{p}_netmean": z["n_mean30"], f"{p}_netage": z["n_age"], f"{p}_netkm": z["n_km"]}, index=g.index))
    pd.concat(out).astype("float32").to_parquet(o, compression="zstd")
    print(len(out), "days,", sum(x[f"{p}_net"].notna().sum() for x in out), "rows with a look")


if __name__ == "__main__":
    what, work, listed, folder, o = sys.argv[1:]
    days = B.words(listed)
    if set(days) - B.open_days():
        raise SystemExit("days that aren't open")
    if what in ("join", "join-extra"):
        join(work, days, folder, o, "e" if what == "join-extra" else "s")
    else:
        d, _ = B.storms(work)
        with ThreadPoolExecutor(8) as ex:
            js = [j for g in ex.map(day_jobs, [(x, f"{folder}/{x}.parquet", d[d.day == x]) for x in days if os.path.exists(f"{folder}/{x}.parquet")]) for j in g]
        json.dump(js, open(o, "w"))
        print(len(js), "volumes,", sum(len(j["cells"]) for j in js), "looks")
