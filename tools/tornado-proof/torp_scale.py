"""
How large is the azimuthal shear at reports under other readings of the TORP paper? Learning years only (2013 to 2016), no model, no test year.

  python torp_scale.py <tools/torp-rebuild at commit 503735f85> <folder with train.parquet and train.jsonl> <storm events>     (learn.py table makes
  the first, branch torp-rebuild-data holds the second). If <folder>/scale.parquet is there, it only counts.

700 volumes with a tornado's report and 700 with hail or wind, by lot. The strongest shear within 10 km (and 25 m a minute) of each report, as the
paper links them. What came out: TORP-PAPER.md, section 11.
"""

import sys, os, json

os.environ["OMP_NUM_THREADS"] = "1"
sys.path[:0] = [sys.argv[1]]
import numpy as np, pandas as pd, level2, recipe as T
from numba import njit
from run import metres
from multiprocessing import Pool

S = sys.argv[2] + "/"


@njit(cache=True)
def sh(v, across, deep, need):
    na, ng = v.shape
    out = np.full((na, ng), np.nan, np.float32)
    for a in range(na):
        for g in range(ng):
            if v[a, g] == v[a, g]:
                out[a, g] = T.slope(v, a, g, across, deep, need)[0]
    return out


def job(j):
    try:
        s, _ = level2.lowest(j["key"], False)
        if not s or "lat" not in s[0]:
            return []
        s = s[0]
        raw = T.unfold(s["VEL"], s["nyq"], el=s["el"])
        med = T.median3(raw)
        ref = T.median3(s["REF"])
        m = T.mask(ref) if hasattr(T, "mask") else T.masks(ref)[0]
        V = {
            "base": sh(med, 2500.0, 750.0, 2 / 3),
            "no median": sh(raw, 2500.0, 750.0, 2 / 3),
            "1500 m": sh(med, 1500.0, 750.0, 2 / 3),
            "1500 no med": sh(raw, 1500.0, 750.0, 2 / 3),
        }
        V["no median, masked"] = np.where(m, V["no median"], np.nan)
        V["base, masked"] = np.where(m, V["base"], np.nan)
        t = (s["t0"] + s["t1"]) / 2
        best = {}
        for i, la, lo, tp, off in j["points"]:
            if abs(tp - t) <= 90 and (i not in best or abs(tp - t) < abs(best[i][2] - t)):
                best[i] = (la, lo, tp, off)
        out = []
        for i, (la, lo, _, off) in best.items():
            x, y = metres(s["lat"], s["lon"], la, lo)
            r = dict(id=i, key=j["key"], km=np.hypot(x, y) / 1000)
            for n, v in V.items():
                p = T.nearest_peak({"naz": s["naz"], "shear": v}, x, y, 10000 + 25 * off)
                r[n] = p[2] if p else np.nan
            out.append(r)
        for n in ("base", "no median", "1500 m"):
            w = {"naz": s["naz"], "shear": V[n], "mask": m}
            out.append(dict(id=-1, key=j["key"], km=0, what=n, objects=len(T.objects(w))))
        return out
    except Exception as e:
        return [dict(id=-2, key=j["key"], why=repr(e)[:80])]


if __name__ == "__main__":
    if not os.path.exists(S + "scale.parquet"):
        d = pd.read_parquet(S + "train.parquet", columns=["key", "src", "rkind", "y", "day"])
        d = d[(d.src == "report") & (d.day >= "2013")]
        g = np.random.default_rng(5)
        tk = g.permutation(d.key[(d.rkind == 0)].unique())[:700]
        nk = g.permutation(d.key[(d.rkind > 0) & (d.y == 0)].unique())[:700]
        want = set(tk) | set(nk)
        jobs = [j for j in map(json.loads, open(S + "train.jsonl")) if j["key"] in want]
        with Pool(4) as p:
            R = [r for x in p.imap_unordered(job, jobs, 4) for r in x]
        pd.DataFrame(R).to_parquet(S + "scale.parquet")
    from choose import quiet_hour
    from reports import reports

    r = pd.read_parquet(S + "scale.parquet")
    print(r.key.nunique(), "volumes, errors", (r.id == -2).sum())
    print(r[r.id == -1].groupby("what").objects.mean())
    # Every report counts, not only those with a row in the learning table: that keeps one row for a place, and a hail or wind report whose peak is
    # an automatic object too isn't in it (so the first count had too few large ones).
    rep = reports(sys.argv[3], range(2013, 2017))
    of, quiet = rep.set_index("id"), set(rep.id[quiet_hour(rep)])
    x = r[r.id >= 0].astype({"id": int})
    tor = x.id.map(of.kind) == 0
    V = ["base", "no median", "1500 m", "1500 no med", "base, masked", "no median, masked"]
    for n, k in (("surveyed tornado", tor & x.id.map(of.surveyed).fillna(False).astype(bool)), ("all tornado", tor), ("hail and wind, hours without a tornado", x.id.isin(quiet))):
        print(n, k.sum(), "of 100 at 0.006 and more:", {v: round(100 * float((x[v][k] >= 0.006).mean()), 1) for v in V})
