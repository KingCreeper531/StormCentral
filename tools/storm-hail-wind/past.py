"""
Idea 4: version 3's inputs and what they did over the last 30 minutes. The same columns from the published storms and the live files.

  python past.py learn <a published year .pkl or .parquet> <out> <work>    rows to learn from, one table per file (work: events/<year>.csv.gz)
  python past.py train <out folder with those tables> <model folder>
  python past.py score <model folder> <tables> <storms folder> <published 2023 .parquet> <scores/past> <list of days>

Truth in the published storms: their own first report of a storm where it is still ahead, and any report of Storm Events within 5 km of a
circle as large as the storm (they come without an outline).
"""
import os
import sys
from multiprocessing import Pool

import lightgbm as lgb
import numpy as np
import pandas as pd
import pyarrow.parquet as pq
from scipy.spatial import cKDTree

import draw_days
import learn as L
import outlines
import published
import reports as R

# Live column (outlines.py) → published column, factor, and digits of the live files.
SAME = {
    "mesh": ("max_mesh", 1, 2), "comp": ("max_compref", 1, 1), "vil": ("max_vil", 1, 0), "ref10": ("max_ref10", 1, 1), "ref20": ("max_ref20", 1, 1), "et50": ("max_etop50", 1, 1),
    "h50": ("max_h50a0c", 1, 1), "maxll": ("max_llazshear", 0.001, 3), "p98ll": ("p98_llazshear", 0.001, 3), "p98ml": ("p98_mlazshear", 0.001, 3), "flash": ("flash_rate", 1, 0),
    "flashd": ("max_tltg_density", 1, 2), "fed": ("max_fed", 1, 0), "icp": ("icp", 100, 0), "size": ("size", 1, 0), "beam": ("beam_hgt", 1, 1),
    "ebshear": ("EBS_merged_smoothed", 1, 0), "mlcape": ("MLCAPE_merged_smoothed", 1, 0), "mucape": ("MUCAPE_merged_smoothed", 1, 0), "dcape": ("DCAPE_merged_smoothed", 1, 0),
    "cape1030": ("CAPE_M10M30_merged_smoothed", 1, 0), "lllr": ("LAPSERATE_03KM_merged_smoothed", 1, 1), "mllr": ("MAX_LAPSERATE_26KM_merged_smoothed", 1, 1), "lcl": ("SFC_LCL_merged_smoothed", 1, 0),
    "wb0": ("WETBULB_0C_HGT_merged_smoothed", 1 / 304.8, 1), "srh01": ("SRH_01KM_merged_smoothed", 1, 0), "srw02": ("SRW02KM_merged_smoothed", 1, 1), "srw46": ("SRW46KM_merged_smoothed", 1, 1),
    "pwat": ("PWAT_merged_smoothed", 1, 1), "wind13": ("MEANWIND_1-3kmAGL_merged_smoothed", 1, 0),
}  # fmt: skip
PAST = ("mesh", "comp", "vil", "ref10", "ref20", "et50", "h50", "maxll", "p98ll", "p98ml", "flash", "flashd", "fed", "icp", "size")
FILES, WINDOW_S, SHARE = 15, 31 * 60, 0.1
KINDS = {"hail1": ("hail", 1), "hail2": ("hail", 2), "wind": ("wind", 0)}
PARAMS = L.PARAMS | {"min_child_samples": 1000}
TREES = 500


def columns(d):
    """d: id, t (s), sorted by both, and SAME's columns, as live → what the model sees."""
    x = {}
    for c, (_, _, digits) in SAME.items():
        v = np.nan_to_num(d[c].to_numpy(np.float64), nan=0.0)
        x[c] = np.round(np.maximum(v, 0), digits).astype(np.float32)
    i, t, n = d.id.to_numpy(), d.t.to_numpy(np.float64), len(d)
    k = np.arange(n)[None, :] - np.arange(FILES + 1)[:, None]
    ok = (k >= 0) & (i[np.maximum(k, 0)] == i)
    k = np.maximum(k, 0)
    age = np.where(ok, t - t[k], 1e9)
    ok = age <= WINDOW_S
    parts = {"new": age < 300, "mean10": age < 660, "mean30": ok}
    ago = {m: (age >= (m - 5) * 60) & (age < (m + 1) * 60) for m in (10, 20, 30)}

    def mean(w, m):
        c = m.sum(0)
        return np.divide((w * m).sum(0), c, out=np.full(n, np.nan, np.float32), where=c > 0)

    for c in PAST:
        w = x[c][k]
        x[c + "_max30"] = np.where(ok, w, -1).max(0)
        x[c + "_mean30"], x[c + "_mean10"], new = mean(w, ok), mean(w, parts["mean10"]), mean(w, parts["new"])
        for m, a in ago.items():
            x[f"{c}_change{m}"] = new - mean(w, a)
    x["seen"] = ok.sum(0).astype(np.float32)  # files of the last half hour
    return pd.DataFrame({c: np.asarray(v, np.float32) for c, v in x.items()}, index=d.index)


def as_live(d):
    """Published rows with live names, sorted by storm and time."""
    q = pd.DataFrame({c: d[p].astype(np.float32) * f for c, (p, f, _) in SAME.items()})
    q["id"], q["t"] = d.IDs.to_numpy(), d.dts.astype("datetime64[s]").astype(np.int64).to_numpy()
    q["lat"], q["lon"] = d.mean_lat.to_numpy(float), d.mean_lon.to_numpy(float)
    return q


def truth_of(d, q, rep):
    """Which rows have a report within the hour, per kind."""
    out = {}
    r_km = np.sqrt(np.maximum(d["size"].to_numpy(float), 0) / np.pi) + R.NEAR_KM
    xy = lambda la, lo: np.c_[la * 111.195, lo * 111.195 * np.cos(np.radians(39))]
    t, here = q.t.to_numpy(float), xy(q.lat.to_numpy(), q.lon.to_numpy())
    ids, first = np.unique(q.id.to_numpy(), return_index=True)
    last = np.r_[first[1:], len(q)]
    for k, (kind, size) in KINDS.items():
        lead = (d[f"first_{kind}_time"].astype("datetime64[s]").astype(np.int64).to_numpy() - t) / 60
        y = (d[kind].to_numpy() >= max(size, 0.1)) & (lead > 0) & (lead <= 60) if k != "hail2" else np.zeros(len(q), bool)
        z = rep[(rep.kind == kind) & (rep["size"] >= size)]
        z = z[(z.t0 > t.min()) & (z.t0 < t.max() + 3600)]
        if len(z):
            tree = cKDTree(here)
            for u in z.itertuples():
                near = np.array(tree.query_ball_point(xy(np.array([u.lat]), np.array([u.lon]))[0], 130))
                if not len(near):
                    continue
                m = near[abs(t[near] - u.t0) <= 180]
                km = np.hypot((q.lat.to_numpy()[m] - u.lat) * 111.195, (q.lon.to_numpy()[m] - u.lon) * 111.195 * np.cos(np.radians(u.lat)))
                for storm in np.unique(q.id.to_numpy()[m[km <= r_km[m]]]):
                    j = np.searchsorted(ids, storm)
                    s = slice(first[j], last[j])
                    y[s] |= (t[s] < u.t0) & (t[s] >= u.t0 - 3600)
        out[k] = y
    return out


def day_rows(a):
    d, rep = a
    d = d.sort_values(["IDs", "dts"], kind="stable").reset_index(drop=True)
    q = as_live(d)
    y = truth_of(d, q, rep)
    near = y["hail1"] | y["wind"]
    keep = np.flatnonzero(near | (np.random.default_rng(int(q.t.iloc[0]) % 2**31).random(len(q)) < SHARE))
    x = columns(q).iloc[keep].reset_index(drop=True)
    for k in y:
        x["_" + k] = y[k][keep]
    return x.assign(_w=np.where(near[keep], 1, 1 / SHARE).astype(np.float32), _day=d.day.iloc[0])


def learn(file, out, work):
    """From 2021 on only free days that aren't my check days; before 2021 nothing was closed, but the tornado proof's old days stay out."""
    d = published.load(file) if file.endswith(".pkl") else pd.read_parquet(file)
    d["day"] = (d.dts - pd.Timedelta(hours=12)).dt.strftime("%Y-%m-%d")
    d = d[d.columns.intersection(["IDs", "dts", "day", "mean_lat", "mean_lon", "hail", "wind", "first_hail_time", "first_wind_time", *(p for p, _, _ in SAME.values())])]
    old = d.day < "2020-10-14"  # the first day of the common lists
    d = d[old | d.day.isin(R.free() - L.CHECK)].reset_index(drop=True)
    years = range(int(d.day.min()[:4]), int(d.day.max()[:4]) + 1)
    early = [y for y in years if y <= 2020]
    rep = pd.concat(([R.reports(work, early, every=True)] if early else []) + ([R.reports(work)] if max(years) > 2020 else []), ignore_index=True)
    todo, by = [], {k: g for k, g in rep.groupby("day")}
    for day, g in d.groupby("day"):
        next_ = str((pd.Timestamp(day) + pd.Timedelta(days=1)).date())
        near = [by[x] for x in (day, next_) if x in by]
        todo.append((g, pd.concat(near) if near else rep[:0]))
    del d
    with Pool(3) as p:
        got = list(p.imap(day_rows, todo, chunksize=2))
    q = pd.concat(got, ignore_index=True)
    os.makedirs(out, exist_ok=True)
    q.to_parquet(f"{out}/{os.path.basename(file).rsplit('.', 1)[0]}.parquet")
    print(q._day.nunique(), "days", len(q), "rows", {k: int(q["_" + k].sum()) for k in KINDS})


def train(folder, model, seed=0):
    q = pd.concat([pd.read_parquet(f"{folder}/{f}") for f in sorted(os.listdir(folder)) if f.endswith(".parquet")], ignore_index=True)
    cols = [c for c in q if c[0] != "_"]
    os.makedirs(model, exist_ok=True)
    x, w = q[cols].to_numpy(np.float32), q._w.to_numpy()
    print(q._day.nunique(), "days, 2023 and later:", int((q._day >= "2023").sum()), x.shape)
    for k in KINDS:
        b = lgb.train(PARAMS | {"seed": seed}, lgb.Dataset(x, q["_" + k].to_numpy(np.float32), weight=w, feature_name=cols), TREES)
        b.save_model(f"{model}/{k}.txt")
        g = b.feature_importance("gain")
        print(k, " ".join(f"{cols[i]}:{100 * g[i] / g.sum():.0f}" for i in np.argsort(-g)[:14]), flush=True)


def rows(day, storms, year):
    """A day's storms at every file with version 3's inputs: from the live files, or from the published year. → columns() and where they are."""
    if day >= draw_days.NEW:
        D = outlines.Day(storms, day)
        q = pd.DataFrame({c: D.d[c] for c in SAME} | {"t": D.d["t"], "id": D.track, "lat": D.d["lat"], "lon": D.d["lon"]})
    else:
        d = pd.read_parquet(year, filters=[("day", "==", day)])
        q = as_live(d.sort_values(["IDs", "dts"], kind="stable").reset_index(drop=True))
    return columns(q), q


def score(model, tables, storms, year, out, listed):
    os.makedirs(out, exist_ok=True)
    m = {k: lgb.Booster(model_file=f"{model}/{k}.txt") for k in KINDS}
    names = m["hail1"].feature_name()
    at = lambda s, la, lo: np.c_[s // 60 * 50.0, la * 111.195, lo * 111.195 * np.cos(np.radians(la))]
    for day in open(listed).read().split():
        f = f"{tables}/{day}.parquet"
        if not os.path.exists(f) or os.path.exists(f"{out}/{day}.parquet") or draw_days.kind(day) not in ("new", "published"):
            continue
        t = pq.read_table(f, columns=["_t", "_lat", "_lon", "_3hail"]).to_pandas()
        o = np.full((len(t), len(KINDS)), np.nan, np.float32)
        x, q = rows(day, storms, year)
        far, k = cKDTree(at(q.t.to_numpy(), q.lat.to_numpy(), q.lon.to_numpy())).query(at(t._t.to_numpy(), t._lat.to_numpy(), t._lon.to_numpy()))
        ok = far < 3
        z = x[names].to_numpy(np.float32)[k[ok]]
        for a, kind in enumerate(KINDS):
            o[ok, a] = 100 * m[kind].predict(z, num_threads=3) if ok.any() else []
        pd.DataFrame(o, columns=list(KINDS)).to_parquet(f"{out}/{day}.parquet")
        print(day, len(t), "rows, scored", round(float(ok.mean()), 2), "of those with version 3", round(float(ok[t._3hail.notna()].mean()), 3), flush=True)


if __name__ == "__main__":
    {"learn": learn, "train": train, "score": score}[sys.argv[1]](*sys.argv[2:])
