"""
Picks and reads scans for the unfolding check: whole volumes and the Level III velocity of their lowest tilt. No truth is read.

  python unfold_get.py <older-days.parquet> <work> <unfold.cjs> <G|U> <days> <scans a day>
G: days since July 2022 (Level III as fine as the radar), U: May 2020 to December 2021 (a degree wide).
Days are drawn by a seed; on each the radar and the two hours with the most listed rotating storms.
"""
import datetime as dt
import json
import os
import subprocess
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, f"{HERE}/../tornado-look")
import radar  # noqa: E402
from storms import RADARS  # noqa: E402
from truth import km  # noqa: E402

SITES = sorted(RADARS)
LAT, LON = np.array([RADARS[s] for s in SITES]).T


def pick(table, kind, days, each):
    d = pd.read_parquet(table, columns=["day", "known", "lat", "lon", "first"])
    d["day"] = d.day.astype(str)
    a, b = ("2022-07-01", "2022-12-31") if kind == "G" else ("2020-05-01", "2021-12-31")
    d = d[(d.day >= a) & (d.day <= b) & (d["first"] >= 0.02)]
    d["t"] = d.known.astype("datetime64[s, UTC]").astype("int64")
    names = sorted(d.day.unique())
    r = np.random.default_rng(5)
    out = []
    for day in r.permutation(names)[: days * 2]:
        q = d[d.day == day]
        far = km(q.lat.to_numpy()[:, None], q.lon.to_numpy()[:, None], LAT[None], LON[None])
        q = q.assign(site=np.array(SITES)[far.argmin(1)], far=far.min(1), slot=q.t // 7200)
        q = q[q.far < 120]
        if not len(q):
            continue
        (site, slot), _ = max(q.groupby(["site", "slot"]).size().items(), key=lambda x: (x[1], x[0]))
        date = dt.datetime.fromtimestamp(slot * 7200, dt.timezone.utc).date()
        v = {t: k for t, k in radar.volumes("K" + site, date).items() if slot * 7200 <= t < (slot + 1) * 7200}
        l3 = {}
        for c in ("N0G", "N0U"):
            l3 = {**radar.level3_files(site, c, date), **l3}
        both = [(t, k, l3[g][0]) for t, k in sorted(v.items()) for g in [min(l3, key=lambda x: abs(x - t), default=None)] if g is not None and abs(g - t) <= 2]
        if len(both) < 3:
            continue
        out += [(day, site, *x) for x in both[:: max(1, len(both) // each)][:each]]
        if len({x[0] for x in out}) == days:
            break
    return out


def work(a):
    i, rows, folder, script = a
    lines = []
    for day, site, t, vol, guide in rows:
        n = f"{folder}/{site}-{t}"
        if os.path.exists(n + ".fold"):
            continue
        x, y = radar.get(f"{radar.L2}/{vol}"), radar.get(f"{radar.L3}/{guide}")
        if x is None or y is None:
            continue
        open(n + ".vol", "wb").write(x.content)
        open(n + ".l3", "wb").write(y.content)
        lines.append(json.dumps({"volume": n + ".vol", "guide": n + ".l3", "out": n + ".fold"}))
        if len(lines) == 5:
            run(i, lines, folder, script)
            lines = []
    run(i, lines, folder, script)


def run(i, lines, folder, script):
    if lines:
        open(f"{folder}/{i}.list", "w").write("\n".join(lines))
        o = subprocess.run(["node", script, f"{folder}/{i}.list"], capture_output=True, text=True)
        open(f"{folder}/{i}.log", "a").write(o.stdout + o.stderr[-500:])
        for l in lines:
            j = json.loads(l)
            os.remove(j["volume"])
            os.remove(j["guide"])


if __name__ == "__main__":
    table, folder, script, kind, days, each = sys.argv[1:]
    folder = f"{folder}/{kind}"
    os.makedirs(folder, exist_ok=True)
    rows = pick(table, kind, int(days), int(each))
    json.dump(rows, open(f"{folder}/scans.json", "w"))
    print(len(rows), "scans,", len({x[0] for x in rows}), "days,", len({x[1] for x in rows}), "radars", flush=True)
    with Pool(4) as p:
        p.map(work, [(i, rows[i::4], folder, script) for i in range(4)])
    print("done", sum(f.endswith(".fold") for f in os.listdir(folder)))
