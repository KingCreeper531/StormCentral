"""
The paper's open points side by side, on a part of the learning volumes of 2011 to 2016.

  python variants.py pick <jobs.jsonl> <out.jsonl> <with a tornado> <without>
  python variants.py read <jobs.jsonl> <out folder> [processes]
  python variants.py count <storm events> <out folder>

How they are compared (written before the first count): each year left out in turn, both rounds of learning as in the paper. The unit is a tornado report
in a scan, the same ones for every way; one without shear near it, or under 0.006, is missed. Found, at the same number of false automatic objects for
every way: 4.2 and 0.65 of 100 of the base's objects without a tornado, which is what the paper has at 50% and at 80%. A way replaces the base if its mean
gain over both is above zero with its 90% range (days drawn again); otherwise the paper's wording, or where it has none the base, stays.
"""
import json
import os
import sys
import time

os.environ.setdefault("NUMBA_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

import level2
import recipe as T
from run import metres, place

# name: (share of the kernel that must hold data, joining distance, options of the predictors)
WAYS = {
    "base": (2 / 3, T.MERGE, {}),
    "half": (0.5, T.MERGE, {}),
    "whole": (0.999, T.MERGE, {}),
    "text merge": (2 / 3, None, {}),
    "masked": (2 / 3, T.MERGE, {"masked": True}),
    "small windows": (2 / 3, T.MERGE, {"wide": 750.0, "deep": 750.0}),
}


def piece(a):
    n, jobs, out = a
    if os.path.exists(f"{out}/{n:04d}.parquet"):
        return len(jobs)
    rows, X = [], []
    with ThreadPoolExecutor(3) as ex:
        for j, (scans, _) in zip(jobs, ex.map(lambda j: level2.lowest(j["key"]), jobs)):
            for s in scans:
                if "lat" not in s or not np.isfinite(s["RHO"]).any():
                    continue
                t = (s["t0"] + s["t1"]) / 2
                best = {}
                for i, la, lo, tp, off in j["points"]:
                    if abs(tp - t) <= 90 and (i not in best or abs(tp - t) < abs(best[i][2] - t)):
                        best[i] = (la, lo, tp, off)
                ready = {}
                w = T.prepare(s)
                ready[2 / 3] = w
                for name, (need, merge, k) in WAYS.items():
                    if need not in ready:
                        ready[need] = {**w, "need": need, "shear": T.shear(w["VEL"], need)}
                    v = ready[need]
                    found = [(0, o[0], o[1], o[2]) for o in T.objects(v, merge=merge)]
                    for i, (la, lo, _, off) in best.items():
                        p = T.nearest_peak(v, *metres(s["lat"], s["lon"], la, lo), 10_000 + 25 * off)
                        # A report without any shear near it stays in the list, as one that can't be found.
                        found.append((i, *(p or (-1, -1, 0.0))))
                    done = {}
                    for i, a_, g, z in found:
                        if a_ >= 0 and (a_, g) not in done:
                            done[a_, g] = T.predictors(v, a_, g, **k)
                        la, lo = place(s["lat"], s["lon"], *T.xy(w, a_, g)) if a_ >= 0 else (np.nan, np.nan)
                        rows.append((name, j["key"], 0, s["t0"], s["t1"], la, lo, i, z, j["w"], j["tor"]))
                        X.append(done[a_, g] if a_ >= 0 else np.full(len(T.NAMES), np.nan, np.float32))
    d = pd.DataFrame(rows, columns="way key scan t0 t1 lat lon kind shear w tor".split())
    pd.concat([d, pd.DataFrame(np.stack(X), columns=T.NAMES)], axis=1).to_parquet(f"{out}/{n:04d}.parquet")
    return len(jobs)


def count(folder, out):
    import glob

    import label
    from learn import TABLE2, once, published
    from reports import points, reports

    d = pd.concat(map(pd.read_parquet, sorted(glob.glob(f"{out}/*.parquet"))), ignore_index=True)
    print(d.key.nunique(), "volumes")
    rep = reports(folder, range(2011, 2017))
    pts = points(rep)
    got, neg = {}, None
    for way in WAYS:
        q = label.label(d[d.way == way].reset_index(drop=True), rep, pts)
        q["day"] = pd.to_datetime(q.t0 - 43200, unit="s").dt.strftime("%Y-%m-%d")
        u = once(q[q.shear > 0])
        u = u[u[TABLE2].notna().mean(axis=1) >= 0.75].reset_index(drop=True)
        q = q[((q.kind == 0) & (q.y == 0)) | (q.rkind == 0)].reset_index(drop=True)
        p = np.zeros(len(q))
        for y in range(2012, 2017):
            here = (q.day.str[:4] == str(y)) | ((y == 2012) & (q.day < "2012"))
            m, _ = published(u[~u.day.isin(set(q.day[here]))].reset_index(drop=True), trees=100, first=50)
            p[here] = m(q[here])
        p[q.shear < 0.006] = 0
        t = q.rkind == 0
        got[way] = (q[t].assign(p=p[t]).sort_values(["key", "kind"], ignore_index=True), q[~t].assign(p=p[~t])[["day", "w", "p"]].reset_index(drop=True))
        neg = got[way][1].w.sum() if way == "base" else neg
        print(way, "| tornado points over 0.006:", round(100 * np.average(q.shear[t] >= 0.006, weights=q.w[t]), 1), "| objects without a tornado against the base:", round(got[way][1].w.sum() / neg, 2), flush=True)
    days = np.array(sorted(d.assign(day=pd.to_datetime(d.t0 - 43200, unit="s").dt.strftime("%Y-%m-%d")).day.unique()))
    at = {x: i for i, x in enumerate(days)}
    draws = [np.ones(len(days))] + [np.bincount(r, minlength=len(days)).astype(float) for r in np.random.default_rng(1).integers(len(days), size=(500, len(days)))]
    res = {}
    for way, (t, n) in got.items():
        o = np.argsort(-n.p.to_numpy())
        np_, nw, nd, tp, tw, td = n.p.to_numpy()[o], n.w.to_numpy()[o], n.day.map(at).to_numpy()[o], t.p.to_numpy(), t.w.to_numpy(), t.day.map(at).to_numpy()
        base = got["base"][1]
        bw, bd = base.w.to_numpy(), base.day.map(at).to_numpy()
        r = []
        for c in draws:
            cum, total, W = np.cumsum(nw * c[nd]), (bw * c[bd]).sum(), tw * c[td]
            r.append([100 * W[tp > np_[min(len(np_) - 1, np.searchsorted(cum, share * total))]].sum() / W.sum() for share in (0.042, 0.0065)])
        res[way] = np.array(r)
    print("tornado points", len(got["base"][0]), "| way: found at the paper's 50% and 80% number of false ones; gain over the base, mean of both, 90% range")
    for way, r in res.items():
        g = (r - res["base"]).mean(1)
        print(f"{way}: {r[0, 0]:.1f} {r[0, 1]:.1f} | {g[0]:+.2f} [{np.percentile(g[1:], 5):+.2f} to {np.percentile(g[1:], 95):+.2f}]")


if __name__ == "__main__":
    if sys.argv[1] == "count":
        count(*sys.argv[2:])
        sys.exit()
    what, src, out, *a = sys.argv[1:]
    js = [json.loads(l) for l in open(src)]
    if what == "pick":
        yes, no = [j for j in js if j["tor"]], [j for j in js if not j["tor"]]
        a, b = int(a[0]), int(a[1])
        for j in yes:
            j["w"] *= len(yes) / a
        for j in no:
            j["w"] *= len(no) / b
        js = yes[:a] + no[:b]
        js = [js[i] for i in np.random.default_rng(1).permutation(len(js))]
        with open(out, "w") as f:
            f.writelines(json.dumps(j) + "\n" for j in js)
        print(len(js))
    else:
        os.makedirs(out, exist_ok=True)
        t, n = time.time(), 0
        with Pool(int(a[0]) if a else 5) as p:
            for k in p.imap_unordered(piece, [(i, js[q : q + 50], out) for i, q in enumerate(range(0, len(js), 50))]):
                n += k
                print(n, f"{time.time() - t:.0f} s", flush=True)
