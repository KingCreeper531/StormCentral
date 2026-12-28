"""
The tested version of our rebuild of TORP's published recipe as one more voice for the join of the two tornado paths.

  python voice.py jobs <places.parquet> <jobs.jsonl>
  python run.py <jobs.jsonl> <run folder> 5 --every          run.py of the tested version, unchanged
  python voice.py say <places.parquet> <run folder> <forest.joblib> <out.parquet>
  python voice.py split <places.parquet> <jobs.jsonl> <parts.json>       four parts of whole radars, about as many volumes each
  python voice.py part <places.parquet> <parts.json> <n> <out.parquet>   the places of one part
  python voice.py digits <run folder> <forest.joblib>                    every chance of a run in full digits, for comparing machines

Needs the tested code first on the path: PYTHONPATH=<checkout of 503735f8>/tools/torp-rebuild

THE RULE, written 2026-12-25 before anything was loaded. Nothing about tornadoes, marks or scores of these days is known here, and nothing is compared with them.
- Radar: the one nearest to the place, up to 160 km. Farther away: not looked.
- Scan: every lowest scan counts, extra ones in the middle of a volume too. One is there 45 seconds after its last ray (15 for the delivery of the live pieces, 30 for
  the calculation: RULES.md, "Raw radar data"). The newest that is there by t, its last ray at most 10 minutes before t. None: not looked.
- Place: moved back along its motion from t to the middle of the scan (the same as moving the object on to t).
- Chance: the highest of all objects within 10 km of that place, from the forest of the one test (all points, mask 0), as it comes, without calibration.
  No object there: 0. No scan: empty, with the reason in `why`. Beside it, only to be shown: the nearest object's chance and distance.
- Only the forest, code and settings of the test on 2017 and 2018. Learned from 2011 to 2016; no setting was chosen on a day after 2016, but for the
  unfolding, which was compared on 36 days of July to December 2022, without tornadoes.
"""
import datetime as dt
import glob
import json
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd

from reports import km, radars

READY, OLD, FAR, NEAR = 45, 600, 160, 10
UTC = dt.timezone.utc


def at_radar(d):
    r = radars()
    far = np.stack([km(a, b, d.lat.to_numpy(float), d.lon.to_numpy(float)) for a, b in r.values()], 1)
    return d.assign(radar=np.array(list(r))[far.argmin(1)], far=far.min(1))


def jobs(places, out):
    from jobs import volumes

    d = at_radar(pd.read_parquet(places))
    d = d[d.far <= FAR]
    need = sorted({(r, dt.datetime.fromtimestamp(t + s, UTC).date()) for r, t in zip(d.radar, d.t // 600 * 600) for s in (-1800, 600)})
    with ThreadPoolExecutor(24) as ex:
        lists = list(ex.map(lambda n: volumes(*n), need))
    keys = {}
    for icao, q in d.groupby("radar"):
        vol = {t: k for (r, _), v in zip(need, lists) if r == icao for t, k in v.items() if "_MDM" not in k}
        ts = np.array(sorted(vol))
        if not len(ts):
            continue
        # The last two volumes that had begun a minute before: the newer one's first scan may not be through yet.
        i = np.searchsorted(ts, q.t.to_numpy() - 60, "right")
        for k in (1, 2):
            for j, t in zip(i[i >= k] - k, q.t.to_numpy()[i >= k]):
                if ts[j] >= t - OLD - 600:
                    keys[vol[ts[j]]] = int(ts[j])
    js = [{"key": k, "t": t, "points": []} for k, t in sorted(keys.items(), key=lambda x: x[0])]
    np.random.default_rng(1).shuffle(js)
    with open(out, "w") as f:
        f.writelines(json.dumps(j) + "\n" for j in js)
    print(len(d), "places,", len(js), "volumes")


def say(places, run, forest, out):
    import __main__
    import joblib
    import learn
    from settle import at_mask

    __main__.Model = learn.Model
    m = joblib.load(forest)
    m.f.n_jobs = 1  # several threads add the trees up in changing order, and the last digit moves
    files = sorted(glob.glob(f"{run}/*.parquet"))
    o = pd.concat(map(pd.read_parquet, files), ignore_index=True)
    o["radar"] = o.key.str[11:15]
    o = at_mask(o.assign(src="auto"), "0")
    o["p"] = np.where(o.shear < 0.006, 0, m(o))
    d = at_radar(pd.read_parquet(places))
    log = pd.concat(map(pd.read_csv, sorted(glob.glob(f"{run}/*.csv"))), ignore_index=True)
    # A volume that was read but held no object at all is a scan too, through about 40 seconds after its begin. (A second scan of a volume without any object
    # leaves no trace; then the scan before it counts.)
    none = log[(log.scans > 0) & ~log.key.isin(set(o.key))].key
    begin = pd.to_datetime(none.str.extract(r"(\d{8}_\d{6})")[0], format="%Y%m%d_%H%M%S").astype("datetime64[s]").astype("int64")
    empty = pd.DataFrame({"radar": none.str[11:15], "t0": begin + 20.0, "t1": begin + 40.0})
    res = pd.DataFrame({"row": d["row"], "chance": np.nan, "why": np.where(d.far > FAR, "beyond 160 km", "no scan"), "away": np.nan, "shear": np.nan, "nearest": np.nan, "nearest_km": np.nan, "age": np.nan, "radar": d.radar, "far": d.far})
    res.index = d.index
    for r, q in d[d.far <= FAR].groupby("radar"):
        x = o[o.radar == r].sort_values(["t1", "t0"])
        s = pd.concat([x[["t0", "t1"]], empty.loc[empty.radar == r, ["t0", "t1"]]]).drop_duplicates("t1").sort_values("t1").to_numpy()
        for i, t, la, lo, e, n in zip(q.index, q.t, q.lat, q.lon, q.east, q.north):
            k = np.searchsorted(s[:, 1], t - READY, "right") - 1 if len(s) else -1
            if k < 0 or s[k, 1] < t - OLD:
                continue
            back = t - (s[k, 0] + s[k, 1]) / 2
            la0, lo0 = la - n * back / 111195, lo - e * back / (111195 * np.cos(np.radians(la)))
            res.loc[i, ["chance", "why", "age"]] = [0.0, "", float(t - s[k, 1])]
            c = x[x.t1 == s[k, 1]]
            a = km(la0, lo0, c.lat.to_numpy(), c.lon.to_numpy())
            c = c.assign(a=a)[a <= NEAR]
            if len(c):
                b = c.loc[c.p.idxmax()]
                near = c.loc[c.a.idxmin()]
                res.loc[i, ["chance", "away", "shear", "nearest", "nearest_km"]] = [b.p, b.a, b.shear, near.p, near.a]
    res.insert(2, "looked", res.chance.notna())
    res.to_parquet(out, index=False)
    print(len(res), "places; looked", int(res.chance.notna().sum()), "with an object", int(res.away.notna().sum()), "| age of the scan, middle", round(float(res.age.median())), "s")


def split(places, joblist, out):
    from collections import Counter

    n = Counter(json.loads(l)["key"][11:15] for l in open(joblist))
    n.update({r: 0 for r in at_radar(pd.read_parquet(places)).radar.unique()})
    parts, size = [[] for _ in range(4)], [0] * 4
    for r, k in sorted(n.items(), key=lambda x: (-x[1], x[0])):
        i = size.index(min(size))
        parts[i].append(r)
        size[i] += k
    json.dump([sorted(p) for p in parts], open(out, "w"))
    print(size)


def part(places, parts, n, out):
    d = pd.read_parquet(places)
    d = d[at_radar(d).radar.isin(json.load(open(parts))[int(n)])]
    d.to_parquet(out)
    print("part", n, "has", len(d), "places")


def digits(run, forest):
    import hashlib

    import __main__
    import joblib
    import learn
    from recipe import TABLE2
    from settle import at_mask

    __main__.Model = learn.Model
    m = joblib.load(forest)
    m.f.n_jobs = 1
    o = at_mask(pd.concat(map(pd.read_parquet, sorted(glob.glob(f"{run}/*.parquet"))), ignore_index=True).assign(src="auto"), "0")
    p = m(o)
    print(len(o), "objects; chances", hashlib.sha256(np.asarray(p, "<f8").tobytes()).hexdigest()[:16], "; predictors", hashlib.sha256(o[TABLE2].to_numpy("<f4").tobytes()).hexdigest()[:16], "; first ones", [repr(float(x)) for x in p[:4]])


if __name__ == "__main__":
    {"jobs": jobs, "say": say, "split": split, "part": part, "digits": digits}[sys.argv[1]](*sys.argv[2:])
