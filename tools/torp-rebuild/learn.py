"""
Learns the published form and counts it.

  python learn.py table <storm events> <run folder> <jobs.jsonl> <years> <out.parquet> [anywhere or inside]
  python learn.py curve <train.parquet>                          a whole year left out, more and more days of the others
  python learn.py fit <train.parquet> <model.joblib> <mask> <"two rounds" or "all points"> [trees]
  python learn.py count <model.joblib> <test.parquet> <out.json> <mask>
"""
import glob
import json
import sys

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier

import label
from recipe import NAMES, TABLE2
from reports import points, reports

def west(lat, lon):
    """The Weather Service's Western Region by place, simplified to boxes (MT, ID, WA, OR, CA, NV, UT, AZ)."""
    lat, lon = np.asarray(lat), np.asarray(lon)
    return lon < np.select([lat >= 45, lat >= 41], [-104.05, -111.05], -109.05)


def once(d):
    """The same place found twice in a scan: a report's point that is an automatic object too, or two reports at one peak. One row stays, a surveyed tornado first; `auto` says whether the automatic way found it."""
    d["rank"] = np.select([(d.src == "report") & (d.rkind == 0), d.src == "report"], [0.0, 2.0], 1.0)
    d.loc[(d.src == "auto") & (d.y == 1), "rank"] = 0.5
    d.loc[d.y < 0, "rank"] = 3
    place = d.key + "/" + d.scan.astype(str) + "/" + d.lat.round(4).astype(str) + "/" + d.lon.round(4).astype(str)
    d["auto"] = place.isin(set(place[d.src == "auto"]))
    d = d.assign(place=place).sort_values(["rank", "surveyed"], ascending=[True, False], kind="stable").drop_duplicates("place").sort_index().drop(columns=["place", "rank"])
    return d


def table(folder, run, jobs, years, out, reach="anywhere"):
    """reach: at a report the strongest shear "anywhere" or only "inside" the rain mask."""
    a, b = years.split("-")[0], years.split("-")[-1]
    rep = reports(folder, range(int(a), int(b) + 1))
    pts = points(rep)
    files = sorted(glob.glob(f"{run}/*.csv"))
    log = pd.concat([pd.read_csv(f) for f in files])
    d = pd.concat([pd.read_parquet(f[:-4] + ".parquet") for f in files], ignore_index=True)
    d = d[d.key.isin(set(log.key[log.dual == 1]))].reset_index(drop=True)
    bit = 1 if reach == "anywhere" else 2
    d = d[(d.kind == 0) | (((-d.gates) & bit) > 0)].reset_index(drop=True)
    d = label.label(d, rep, pts)
    w = {j["key"]: j["w"] for j in map(json.loads, open(jobs))}
    d["w"] = d.key.map(w).astype(np.float32)
    # A day runs from 12 to 12 UTC.
    d["day"] = pd.to_datetime(d.t0 - 43200, unit="s").dt.strftime("%Y-%m-%d")
    d["ef"] = d.kind.map(rep.set_index("id").ef).where(d.src == "report", -9).fillna(-1).astype(int)
    d = once(d)
    d = d[d[TABLE2].notna().mean(axis=1) >= 0.75].reset_index(drop=True)
    d.to_parquet(out)
    print(len(log), "volumes,", int(log.dual.sum()), "dual,", log.why.notna().sum(), "failed;", len(d), "objects", d.groupby(["src", "rkind", "y"]).size().to_dict())


def parts(d):
    """The paper's learning points: kind 1 (reports, tornadoes only if surveyed), and all of kind 2 (automatic objects)."""
    one = (d.src == "report") & (d.y >= 0) & ((d.rkind != 0) | d.surveyed)
    two = d.auto & (d.y >= 0)
    return one.to_numpy(), two.to_numpy()


def forest(trees=500, **k):
    # The paper's "balanced_subsample" is done by the weights in Model.fit, because a volume without a tornado stands for several.
    o = dict(n_estimators=trees, criterion="entropy", max_depth=10, max_features=None, min_samples_leaf=3, min_samples_split=5, bootstrap=True, n_jobs=4, random_state=1)
    return RandomForestClassifier(**(o | k))


class Model:
    """The forest with the means that stand in for missing predictors."""

    def __init__(self, names=TABLE2, trees=500, **k):
        self.names, self.f = list(names), forest(trees, **k)

    def fit(self, d):
        X, y = d[self.names].to_numpy(np.float32), d.y.to_numpy()
        # Both kinds weigh the same together.
        w = d.w.to_numpy(float)
        w = np.where(y == 1, w / w[y == 1].sum(), w / w[y == 0].sum()) * len(y) / 2
        self.mean = np.nanmean(X, 0)
        self.f.fit(self.full(X), y, sample_weight=w)
        return self

    def full(self, X):
        return np.where(np.isnan(X), self.mean, X).astype(np.float32)

    def __call__(self, d):
        return self.f.predict_proba(self.full(d[self.names].to_numpy(np.float32)))[:, 1]


def published(d, trees=500, first=100, seed=1, names=TABLE2):
    """The two steps of the paper: a first forest from the reports, then all of those, the tornadic automatic objects and the first one's false alarms."""
    one, two = parts(d)
    a = Model(names, first, random_state=seed).fit(d[one])
    p = a(d)
    use = one | (two & ((d.y == 1) | (p > 0.5)).to_numpy())
    return Model(names, trees, random_state=seed).fit(d[use]), use


def test_set(d):
    """The paper's test without the ones picked by hand: reports of all kinds and all automatic objects."""
    return d[d.y >= 0]


LEVELS, RATE = (0.3, 0.5, 0.7, 0.8, 0.9), 0.074


def counts(k, n, y, p, w):
    """Per group k: hits and false ones at every level, all with and all without a tornado."""
    c = [np.bincount(k, w * y, n), np.bincount(k, w * (1 - y), n)]
    for l in LEVELS:
        c += [np.bincount(k, w * y * (p >= l), n), np.bincount(k, w * (1 - y) * (p >= l), n)]
    return np.stack(c, 1)


def rates(c, mix=True):
    """Found, right (both of 100) and CSI at every level, from rows of counts. mix: the ones without a tornado weighted to the paper's share."""
    P, N = c[:, 0], c[:, 1]
    f = P * (1 - RATE) / RATE / N if mix else 1.0
    out = {}
    with np.errstate(invalid="ignore", divide="ignore"):
        for i, l in enumerate(LEVELS):
            tp, fp = c[:, 2 + 2 * i], c[:, 3 + 2 * i] * f
            out[f"{100 * l:.0f}%"] = {"found": 100 * tp / P, "right": 100 * tp / (tp + fp), "csi": tp / (P + fp)}
    return out


def auc(y, p, w):
    from sklearn.metrics import roc_auc_score

    return float(roc_auc_score(y, p, sample_weight=w))


def on_curve(t, p):
    """Weighted to the paper's share: the best CSI, and how many are right where the paper finds 57, 37, 28 and 13 of 100; the most found with 45 and with 70 right."""
    y, w = t.y.to_numpy(float), t.w.to_numpy(float)
    P, N = (w * y).sum(), (w * (1 - y)).sum()
    o = np.argsort(-p, kind="stable")
    # Whole steps only: objects with the same probability come together.
    last = np.append(np.diff(p[o]) != 0, True)
    tp, fp = np.cumsum((w * y)[o])[last] / P, np.cumsum((w * (1 - y))[o])[last] / N * (1 - RATE) / RATE
    right, csi = 100 * tp / (tp + fp), tp / (1 + fp)
    k = int(np.argmax(csi))
    out = {"best CSI": [round(float(csi[k]), 3), "found", round(100 * float(tp[k]), 1), "right", round(float(right[k]), 1), "at", round(float(p[o][last][k]), 3)]}
    for f in (0.57, 0.37, 0.28, 0.13):
        i = min(np.searchsorted(tp, f), len(tp) - 1)
        out[f"right where {100 * f:.0f} found"] = round(float(right[i]), 1)
    for g in (45, 70, 80):
        i = np.nonzero((right >= g) & (tp > 0.005))[0]
        out[f"found where {g} right"] = [round(100 * float(tp[i[-1]]), 1), round(float(csi[i[-1]]), 3)] if len(i) else [0.0, 0.0]
    return out


def ranged(t, p, n=2000):
    """Everything with 95% ranges, days drawn again."""
    y, w = t.y.to_numpy(float), t.w.to_numpy(float)
    days, k = np.unique(t.day, return_inverse=True)
    c = counts(k, len(days), y, p, w)
    rng = np.random.default_rng(1)
    draw = [rng.integers(len(days), size=len(days)) for _ in range(n)]
    b = np.stack([c[i].sum(0) for i in draw])
    out = {"objects": len(t), "tornadic": int(y.sum()), "days": len(days), "tornadic of 100, weighted": round(100 * float((w * y).sum() / w.sum()), 2)}
    out["auc"] = round(auc(y, p, w), 4)
    for name, mix in (("weighted to the paper's share", True), ("as drawn", False)):
        mid, all_ = rates(c.sum(0)[None], mix), rates(b, mix)
        out[name] = {l: {m: [round(float(x), 3) for x in (v[0], *np.nanpercentile(all_[l][m], [2.5, 97.5]))] for m, v in q.items()} for l, q in mid.items()}
    return out


if __name__ == "__main__":
    what, *a = sys.argv[1:]
    if what == "table":
        table(*a)
    elif what == "curve":
        d = pd.read_parquet(a[0])
        year = d.day.str[:4].to_numpy()
        print("share, area, then at 50%: CSI, found, right; at 80%: found, right; points, tornadic ones")
        for share in (0.1, 0.25, 0.5, 1.0):
            rows = []
            for f in ("2013", "2015"):
                tr = d[year != f]
                keep = np.random.default_rng(3).permutation(tr.day.unique())
                tr = tr[tr.day.isin(set(keep[: int(len(keep) * share)]))].reset_index(drop=True)
                te = test_set(d[year == f]).reset_index(drop=True)
                m, use = published(tr, trees=60, first=40)
                y, w, p = te.y.to_numpy(float), te.w.to_numpy(float), m(te)
                p[te.shear.to_numpy() < 0.006] = 0
                r = rates(counts(np.zeros(len(te), int), 1, y, p, w))
                rows.append((auc(y, p, w), r["50%"]["csi"][0], r["50%"]["found"][0], r["50%"]["right"][0], r["80%"]["found"][0], r["80%"]["right"][0], int(use.sum()), int(tr.y[use].sum())))
            print(share, np.round(np.mean(rows, 0), 3), flush=True)
    elif what == "fit":
        # The mask and the way of learning come from settle.py's choice.
        from settle import WAYS, at_mask

        d = at_mask(pd.read_parquet(a[0]), a[2])
        m = WAYS[a[3]](d, int(a[4]) if len(a) > 4 else 500, 1)
        joblib.dump(m, a[1], compress=3)
        print(len(d), "objects,", a[2], a[3], sorted(zip(m.f.feature_importances_.round(3).tolist(), m.names), reverse=True)[:12])
    elif what == "count":
        from settle import at_mask

        m = joblib.load(a[0])
        t = at_mask(pd.read_parquet(a[1]), a[3])
        t = t[t.y >= 0].reset_index(drop=True)
        p = m(t)
        p[t.shear.to_numpy() < 0.006] = 0
        w = west(t.lat, t.lon)
        r = {"all": ranged(t, p), "on the curve": on_curve(t, p)}
        for name, q in (("west", w), ("the rest", ~w), ("automatic objects only", t.auto.to_numpy()), ("reports' points only", (t.src == "report").to_numpy())):
            r[name] = ranged(t[q].reset_index(drop=True), p[q])
        tor = ((t.src == "report") & (t.rkind == 0)).to_numpy()
        r["middle probability by EF"] = {int(e): [round(float(np.median(p[tor & (t.ef == e)])), 3), int((tor & (t.ef == e)).sum())] for e in sorted(t.ef[tor].unique())}
        json.dump(r, open(a[2], "w"), indent=1)
        print(json.dumps(r))
