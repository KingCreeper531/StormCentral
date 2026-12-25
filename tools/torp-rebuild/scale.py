"""
The one repair, step 1: how the azimuthal shear is made, chosen by the paper's own counts and not by skill.

  python scale.py read <train.jsonl> <out folder> <volumes with a tornado> <without>
  python scale.py count <storm events> <out folder>

THE RULE (written 2026-12-25 before the count; the reason is in ../tornado-proof/TORP-PAPER.md, section 11, found by the keeper):
- Tried: velocity smoothed by the 3 x 3 median before the slope or not, and windows of 1,000, 1,500, 2,000 and 2,500 m across. Depth 750 m, two thirds of the
  window filled, as before. On volumes of 2012 to 2016 by lot. No other combination is added afterwards.
- Three counts decide: of 100 report points in a scan, how many have a strongest shear of 0.006 or more within reach: surveyed tornadoes 98, all tornadoes 92,
  hail and wind 65 (the paper: 68 for any severe weather, tornadoes among them). The combination with the smallest mean distance from the three, in points, is
  taken. Within 1.0 point of it, the one nearer to the paper's words: 2,500 m, then smoothed.
- Shown, not deciding, because the paper's number of scans isn't certain: automatic objects without a tornado for a volume (paper's test: about 9), and tornadic
  learning points for 62,405 volumes (paper: 17,336). The second one fitted before the repair (17,648) and speaks against a larger shear if it moves away.
- Only the AzShear predictors and the objects change. Range slope and total slope of the velocity stay on the smoothed field, because there the example tree's
  threshold fits already.
"""
import glob
import json
import os
import sys

os.environ.setdefault("NUMBA_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

import level2
import recipe as T
from run import metres, place

WAYS = [(smooth, across) for smooth in (True, False) for across in (1000.0, 1500.0, 2000.0, 2500.0)]


def piece(a):
    n, jobs, out = a
    rows = []
    with ThreadPoolExecutor(3) as ex:
        for j, (scans, _) in zip(jobs, ex.map(lambda j: level2.lowest(j["key"]), jobs)):
            for s in scans:
                if "lat" not in s or not np.isfinite(s["RHO"]).any():
                    continue
                w, t = T.prepare(s), (s["t0"] + s["t1"]) / 2
                best = {}
                for i, la, lo, tp, off in j["points"]:
                    if abs(tp - t) <= 90 and (i not in best or abs(tp - t) < abs(best[i][2] - t)):
                        best[i] = (la, lo, tp, off)
                for smooth, across in WAYS:
                    v = {**w, "shear": T.shear(w["VEL"] if smooth else w["raw"], T_NEED, across)}
                    rows.append((smooth, across, j["key"], j["tor"], t, 0.0, 0.0, -1, 0.0, 0.0))
                    for o in T.objects(v):
                        rows.append((smooth, across, j["key"], j["tor"], t, *place(s["lat"], s["lon"], *T.xy(v, o[0], o[1])), 0, o[2], o[2]))
                    inside = {**v, "shear": np.where(v["mask"], v["shear"], np.nan)}
                    for i, (la, lo, _, off) in best.items():
                        at = (*metres(s["lat"], s["lon"], la, lo), 10_000 + 25 * off)
                        p, q = T.nearest_peak(v, *at), T.nearest_peak(inside, *at)
                        rows.append((smooth, across, j["key"], j["tor"], t, *(place(s["lat"], s["lon"], *T.xy(v, p[0], p[1])) if p else (0.0, 0.0)), i, p[2] if p else 0.0, q[2] if q else 0.0))
    pd.DataFrame(rows, columns="smooth across key tor t lat lon kind shear inside".split()).to_parquet(f"{out}/{n:04d}.parquet")
    return len(jobs)


T_NEED = 2 / 3


def count(folder, out):
    import label
    from choose import quiet_hour
    from reports import points, reports

    d = pd.concat(map(pd.read_parquet, sorted(glob.glob(f"{out}/*.parquet"))), ignore_index=True)
    rep = reports(folder, range(2012, 2017))
    tor = points(rep[rep.kind == 0])
    r = rep.set_index("id")
    quiet = set(rep.id[quiet_hour(rep)])
    pick = json.load(open(f"{out}/picked.json"))
    d["w"] = np.where(d.tor, pick["tor"], pick["other"])  # volumes of all 62,405 that one stands for
    res = []
    for (smooth, across), q in d.groupby(["smooth", "across"]):
        vol = q[q.kind == -1]
        k = q[q.kind > 0]
        kind, sur = k.kind.map(r.kind), k.kind.map(r.surveyed).fillna(False).astype(bool)
        over = lambda m, c="shear": 100 * np.average(k[c][m] >= 0.006, weights=k.w[m])
        a, b, c = kind == 0, (kind == 0) & sur, k.kind.isin(quiet)
        three = [over(b), over(a), over(c)]
        auto = q[q.kind == 0].reset_index(drop=True)
        near = label.near(auto.t.to_numpy(float), auto.lat.to_numpy(float), auto.lon.to_numpy(float), tor, 5, 20)
        spot = lambda x: x.key + "/" + x.lat.round(4).astype(str) + "/" + x.lon.round(4).astype(str)
        yes = pd.concat([auto[near], k[b & (k.shear > 0)]])
        yes = yes[~spot(yes).duplicated()]
        res.append({"smoothed": smooth, "across": int(across), "surveyed": three[0], "all tornadoes": three[1], "hail, wind": three[2], "distance": np.mean(np.abs(np.subtract(three, (98, 92, 65)))), "none a volume": auto.w[~near].sum() / vol.w.sum(), "tornadic points": yes.w.sum(), "inside the mask: tornadoes": over(a, "inside"), "hail, wind ": over(c, "inside")})
    res = pd.DataFrame(res).sort_values("distance")
    print(d.key.nunique(), "volumes;", int(((d.kind > 0) & d.kind.map(r.kind).eq(0)).sum() / len(WAYS)), "tornado points,", int(d.kind.isin(quiet).sum() / len(WAYS)), "of hail and wind")
    print(res.round(1).to_string(index=False))
    near = res[res.distance <= res.distance.min() + 1.0].assign(words=lambda x: -(x.across == 2500) * 2 - x.smoothed).sort_values(["words", "distance"])
    print("TAKEN:", near.iloc[0][["smoothed", "across", "distance"]].to_dict())


if __name__ == "__main__":
    if sys.argv[1] == "count":
        count(*sys.argv[2:])
    else:
        _, _, src, out, a, b = sys.argv
        js = [j for j in map(json.loads, open(src)) if j["key"][:4] >= "2012"]
        yes, no = [j for j in js if j["tor"]], [j for j in js if not j["tor"]]
        os.makedirs(out, exist_ok=True)
        json.dump({"tor": len(yes) / int(a), "other": len(no) / int(b)}, open(f"{out}/picked.json", "w"))
        # The list is in a random order already.
        js = [j for p in zip(yes[: int(a)], no[: int(b)]) for j in p]
        with Pool(5) as p:
            for n, k in enumerate(p.imap_unordered(piece, [(i, js[q : q + 50], out) for i, q in enumerate(range(0, len(js), 50))])):
                print(n + 1, "pieces", flush=True)
