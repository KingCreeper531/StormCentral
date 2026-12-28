"""
The gate of GATE.md.

  python gate.py <work> <newer-days.parquet> <folder of looks> [<out.json> [<jobs.json>]]

<work>: as for the common judge (Storm Events are fetched). <folder of looks>: scan.py's *.jsonl or *.jsonl.gz and ends*.json.
<jobs.json>: only scans that are in this list count (scan.py jobs, which decides with what was known by then).
"""
import base64
import datetime as dt
import glob
import gzip
import json
import os
import re
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(1, f"{HERE}/../tornado-proof")
import judge as J  # noqa: E402  the common judge, version 4
import pairs as P  # noqa: E402

sys.path.append(f"{HERE}/../tornado-look")
from storms import RADARS  # noqa: E402

CALC_S, PIECE_S, OLD_S, BACK_S, NEAR_KM, GOAL, EVERY_S = 40, 15, 720, 1800, 10, 2.7, 600


def bearing(lat, lon, la, lo):
    a, b, d = np.radians(lat), np.radians(la), np.radians(lo - lon)
    az = np.degrees(np.arctan2(np.sin(d) * np.cos(b), np.cos(a) * np.sin(b) - np.sin(a) * np.cos(b) * np.cos(d))) % 360
    return az, J.truth.km(lat, lon, la, lo)


def looks(folder, days, only=None):
    """day → (ready, start, radar, azimuth, km, 257 values), sorted by ready. Nothing of other days is kept."""
    ends, out, days = {}, {}, set(days)
    for f in glob.glob(f"{folder}/**/ends*.json*", recursive=True):
        ends |= json.load(gzip.open(f) if f.endswith("gz") else open(f))
    for f in sorted(set(glob.glob(f"{folder}/**/*.jsonl*", recursive=True))):
        for l in gzip.open(f, "rt") if f.endswith("gz") else open(f):
            r = json.loads(l)
            if r["day"] not in days or not r.get("looks") or (only is not None and (r["key"], r["day"]) not in only):
                continue
            end = r.get("end") or ends.get(r["key"])
            if not end:
                raise SystemExit(f"no time of the last ray for {r['key']}")
            s = re.search(r"/K(\w{3})/", r["key"])[1]
            for q in r["looks"]:
                h = np.frombuffer(base64.b64decode(q[8]), "<f2").astype(np.float32)
                if len(h) != 256:
                    raise SystemExit(f"{len(h)} inner values, not 256")
                out.setdefault(r["day"], []).append((max(r["up"], end + PIECE_S) + CALC_S, r["start"], s, q[1], q[2] / 1000, np.r_[h, np.float32(q[4])]))
    return {d: sorted(v, key=lambda q: q[0]) for d, v in out.items()}


def level(q, days):
    """The threshold of `second` that begins 2.7 marks a day, by the judge's own marks."""
    lo, hi = 0.0, 1.0
    by = [J.table(g) for _, g in q.groupby("day", observed=True)]
    begin = [J.prepare.run.begins(d) for d, _ in q.groupby("day", observed=True)]
    for _ in range(14):
        mid = (lo + hi) / 2
        n = sum(b <= x[0][i] < b + 86400 for x, b in zip(by, begin) for i in J.marks(x, mid)) / len(days)
        lo, hi = (mid, hi) if n > GOAL else (lo, mid)
    return hi


def day_rows(a):
    """One row per storm and ten minutes: everything pairs.py wants."""
    d, g, ls, tor, strong = a
    if not ls:
        return []
    begin = J.prepare.run.begins(d)
    near = [q for q in tor if q["t1"] > begin - 7200 and q["t0"] < begin + 93600]
    points, out = J.path(near), []
    ready, started, az0, far0 = (np.array([q[k] for q in ls], float) for k in (0, 1, 3, 4))
    site = np.array([RADARS[q[2]] for q in ls], float)
    for storm, s in g.groupby("id", observed=True):
        s = s.sort_values("t")
        first = s["first"].to_numpy(float)
        t, lat, lon, east, north, score = (s[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north", "score"))
        moved = J.at_tornado(s)
        mlat, mlon = moved.lat.to_numpy(float), moved.lon.to_numpy(float)
        high, slot = t[score >= strong], None
        for i in range(len(t)):
            if not begin <= t[i] < begin + 86400 or t[i] // EVERY_S == slot:
                continue
            # A look is ready after its scan began, so none ready more than half an hour ago can be of a newer scan.
            k = np.arange(np.searchsorted(ready, t[i] - BACK_S), np.searchsorted(ready, t[i], side="right"))
            k = k[t[i] - started[k] <= BACK_S]
            if not len(k):
                continue
            back = (t[i] - started[k]) / 1000
            la = lat[i] - north[i] * back / J.KM
            lo = lon[i] - east[i] * back / (J.KM * np.cos(np.radians(lat[i])))
            az, far = bearing(site[k, 0], site[k, 1], la, lo)
            off = np.hypot(far - far0[k], np.radians((az - az0[k] + 180) % 360 - 180) * far)
            got = {}
            for j in np.flatnonzero(off <= NEAR_KM):
                when = started[k[j]]
                if when not in got or off[j] < got[when][0]:
                    got[when] = off[j], ls[k[j]][5], far[j]
            use = sorted(got, reverse=True)[:4]
            if not use or t[i] - use[0] > OLD_S:
                continue
            slot = t[i] // EVERY_S
            r = J.right([np.array([x]) for x in (t[i], mlat[i], mlon[i], east[i], north[i])], 0, points)
            low = score[i] < strong and not ((high <= t[i]) & (high > t[i] - 1800)).any()
            ahead = min((near[x]["t0"] for x in r), default=np.nan) - t[i]
            z = np.zeros((4, 257), np.float32)
            z[: len(use)] = [got[x][1] for x in use]
            out.append((d, storm, t[i], score[i], low, [near[x]["id"] for x in r], ahead, len(use), got[use[0]][2], z, first[i]))
    return out


def main(work, table, folder, out=None, jobs=None):
    days = open(f"{HERE}/gate-days.txt").read().split()
    os.makedirs(work, exist_ok=True)
    J.prepare.sources(work, days)
    tor = J.prepare.tornadoes(work)
    q = pd.read_parquet(table, columns=["day", "storm", "known", "lat", "lon", "east", "north", "second", "first"], filters=[("day", "in", days)])
    q = q.assign(day=q.day.astype(str), t=q.known.astype("datetime64[s, UTC]").astype("int64").astype(float), id=q.storm.astype(str), score=q.second.astype(float))
    for c in ("lat", "lon", "east", "north"):
        q[c] = q[c].astype(float)
    strong = level(J.at_tornado(q), days)
    ls = looks(folder, days, jobs and {(j["key"], j["day"]) for j in json.load(open(jobs))})
    print(len(days), "days, level", round(strong, 4), "; days with looks", len(ls), "; looks", sum(map(len, ls.values())), flush=True)
    with Pool(4) as pool:
        rows = [r for x in pool.imap(day_rows, [(d, g, ls.get(d, []), tor, strong) for d, g in q.groupby("day")], 1) for r in x]
    ids = [r[5] for r in rows]
    day, storm, t, second, low, ahead, have, far = (np.array([r[k] for r in rows]) for k in (0, 1, 2, 3, 4, 6, 7, 8))
    scans, y = np.stack([r[9] for r in rows]), np.array([len(x) > 0 for x in ids])
    # Every tornado weighs the same, every ordinary storm and half hour as well; the shares of right and wrong rows stay.
    w = np.zeros(len(rows))
    n = pd.Series([x for v in ids for x in v]).value_counts()
    for k in np.flatnonzero(y):
        w[k] = sum(1 / n[x] for x in ids[k])
    half = pd.Series([f"{a} {b} {c // 1800:.0f}" for a, b, c in zip(day[~y], storm[~y], t[~y])])
    w[~y] = 1 / half.map(half.value_counts()).to_numpy()
    w[y] *= y.sum() / w[y].sum()
    w[~y] *= (~y).sum() / w[~y].sum()
    # BASE=first: a check that the looks sit at the right storms. The first step has never seen the network.
    p = np.clip(np.array([r[10] for r in rows]) if os.environ.get("BASE") == "first" else second, 1e-5, 1 - 1e-5)
    base = np.log(p / (1 - p))
    first = min(dt.date.fromisoformat(d).toordinal() for d in days) // P.BLOCK
    names = np.unique([dt.date.fromisoformat(d).toordinal() // P.BLOCK - first for d in days])
    block = np.searchsorted(names, [dt.date.fromisoformat(d).toordinal() // P.BLOCK - first for d in day])
    times = P.drawn(len(names))
    count = lambda k: (len({x for v, a in zip(ids, k) if a for x in v}), int(k.sum()))
    print("rows", len(rows), "right", int(y.sum()), "; low chance: tornadoes, rows", count(low & y), "ordinary rows", int((low & ~y).sum()), flush=True)
    per = pd.Series([x["day"] for x in tor if x["day"] in set(days)]).value_counts()
    big = set(per.index[:3])
    res = {"level": strong, "rows": len(rows), "low_tornadoes": count(low & y)[0], "biggest": sorted(big)}
    adds = {way: P.additions(scans, have, y, w, base, day, way, P.fold, P.apart) for way in "AB"}

    def one(way, k, need=None):
        i = np.flatnonzero(k)
        parts = P.wins(base[i], adds[way][i], y[i], w[i], block[i], need and (lambda a, b: need(i[a], i[b])))
        paired = parts[1].sum(1) > 0
        v, many = P.counted(parts, times)
        return {"of_100": round(v, 1), "99": np.percentile(many, [0.5, 99.5]).round(1).tolist(), "90": np.percentile(many, [5, 95]).round(1).tolist(), "rows_with_partner": int(paired.sum()), "rows": len(paired)}, many

    for way in "AB":
        z = {}
        z["main"], m = one(way, low)
        res[way + "_draws"] = m
        z["without the 3 biggest days"], _ = one(way, low & ~np.isin(day, list(big)))
        z["shown: same day only"], _ = one(way, low, lambda a, b: day[b] == day[a])
        z["shown: before touchdown"], _ = one(way, low & (~y | (ahead > 0)))
        for a, b in ((0, 60), (60, 100), (100, 200)):
            z[f"shown: {a} to {b} km"], _ = one(way, low & (far >= a) & (far < b))
        x = z["main"]
        z["passes"] = bool(x["of_100"] >= 55 and x["99"][0] > 50 and z["without the 3 biggest days"]["of_100"] > 50)
        res[way] = z
    d = res.pop("B_draws") - res.pop("A_draws")
    res["B minus A"] = {"of_100": round(res["B"]["main"]["of_100"] - res["A"]["main"]["of_100"], 1), "90": np.percentile(d, [5, 95]).round(1).tolist()}
    print(json.dumps(res, indent=1))
    if out:
        json.dump(res, open(out, "w"), indent=1)


if __name__ == "__main__":
    main(*sys.argv[1:])
