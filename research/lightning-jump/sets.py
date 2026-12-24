"""Tornadoes given to storms, and the comparison sets. Nothing here reads a lightning column except through `jumped`."""
import datetime as dt
import json
import os
import pickle

import numpy as np
import pandas as pd
import shapely

import truth
from tracks import HERE, STEP, allowed, chain, lcc, past

NEAR = 10.0      # km from the storm's outline to the place where the tornado began
STRONG = 0.007   # 1/s: "rotating": where NOAA's own ProbTor text begins to say "moderate" for the 98th percentile of the low-level shear (0-2 km)
VERY = 0.009     # 1/s: where it begins to say "strong"
WINDOW = 15      # steps of 2 minutes: 30 minutes
COLS = ["id", "t", "step", "maxll", "p98ll", "p98ml", "probtor", "beam", "size", "area", "cx", "cy", "lat", "lon", "eni", "eni_dens", "lja", "mucape", "v3",
        "parent", "n", "judged", "start", "inside", "sig"]


def tornadoes():
    p = f"{HERE}/data/tor.pkl"
    if not os.path.exists(p):
        import glob
        pickle.dump(truth.tornadoes(sorted(glob.glob(f"{HERE}/data/se/*.csv.gz"))), open(p, "wb"))
    return pickle.load(open(p, "rb"))


def load(name):
    """The day's storm rows and its tornadoes, each with the storm it began in (or -1)."""
    if not allowed(name):
        raise SystemExit("closed days stay closed until the final rules are read")
    p = f"{HERE}/data/trk/{name}.parquet"
    o = pd.read_parquet(p) if os.path.exists(p) else pd.DataFrame({k: np.zeros(0) for k in ("t", "judged", "wkb")})  # a day without a single outline, see days()
    a = dt.datetime.strptime(name, "%Y-%m-%d").replace(tzinfo=dt.timezone.utc).timestamp() + 43200
    ts = np.unique(o.t.values)
    tor = []
    for q in tornadoes():
        if not a <= q["t0"] < a + 86400:
            continue
        r = {"t": q["t0"], "ef": q["ef"], "id": -1, "km": np.nan, "event": q["id"], "day": name}
        r["x"], r["y"] = (float(v) for v in lcc(q["lat"], q["lon"]))
        if len(ts):
            t = ts[np.argmin(abs(ts - q["t0"]))]
            if abs(t - q["t0"]) <= 300:
                g = o[o.t == t]
                d = shapely.distance(shapely.from_wkb(g.wkb.values), shapely.Point(r["x"], r["y"]))
                j = int(np.argmin(d))
                if d[j] <= NEAR:
                    r["id"], r["km"] = float(g.id.values[j]), float(d[j])
        tor.append(r)
    o["day"] = name
    return o.drop(columns="wkb"), pd.DataFrame(tor)


def window(g, T, n=WINDOW, shift=0):
    """A storm's rows in the n steps before T."""
    k = int(T // STEP)
    s = g.step.values
    return g.iloc[np.searchsorted(s, k - n + 1 - shift) : np.searchsorted(s, k - shift, "right")]


def describe(g, T, shift=0):
    """What is known of a storm at T from the 30 minutes before; None if it wasn't there or can't be judged."""
    w = window(g, T, shift=shift)
    if len(w) < 10 or w.step.values[-1] < int(T // STEP) - shift - 3 or w.judged.sum() < 10:
        return None
    e = w.iloc[-5:]
    m = lambda x: float(np.nanmax(x)) if np.isfinite(x).any() else np.nan
    return {"rot30": m(w.p98ll.values), "rot": m(e.p98ll.values), "rotmax": m(e.maxll.values), "mid": m(e.p98ml.values), "trend": m(e.p98ll.values) - m(w.p98ll.values[:5]),
            "beam": float(np.nanmean(e.beam)) if e.beam.notna().any() else np.nan, "size": float(e["size"].mean()), "age": int(w.step.values[-1] - g.step.values[0]) * 2,
            "probtor": m(e.probtor.values), "eni_dens": m(e.eni_dens.values), "rate": float(np.nanmean(w.n)) / 2, "ratemax": m(w.n.values) / 2,
            "jump": bool(w.start.any()), "jump_early": bool(w.start.values[w.step.values <= int(T // STEP) - shift - 5].any()),
            "jump_clean": bool((w.start.values & ~(w.area.values / w.area.values[np.maximum(np.arange(len(w)) - 3, 0)] > 1.5)).any()),
            "dive": bool((w.sig.values <= -2).any() and np.nanmax(w.n.values) > 20), "sig": m(np.where(np.isfinite(w.sig), w.sig, np.nan)), "lja": m(w.lja.values),
            "grew": m(w.area.values[1:] / w.area.values[:-1]), "lat": float(e.lat.mean()), "lon": float(e.lon.mean()), "v3": bool(e.v3.iloc[-1]),
            "shear": m(e["shear"].values), "srh": m(e.srh.values), "mlcape": m(e.mlcape.values)}


def line(o):
    """Which storm each new number goes on from."""
    p = o[o.parent >= 0].drop_duplicates("id")
    return dict(zip(p.id, p.parent))


def groups(o):
    """Every storm that ever has some rotation, with the past it took over."""
    par, ix, step = line(o), o.groupby("id").indices, o.step.values
    m = o.groupby("id").p98ll.max()
    return {i: o.iloc[past(i, par, ix, step)] for i in m.index}


def spread(tor, par):
    """Each tornado, also for the numbers its storm had before."""
    out = {}
    if len(tor):
        for r in tor[tor.id >= 0].itertuples():
            for i in chain(r.id, par):
                out.setdefault(i, []).append(r.t)
    return out


def risk(gs, tor, cases, par):
    """cases: [(id, T, ef)]. Each with every other strongly rotating storm at the same minute that has no tornado from an hour before to 30 minutes after."""
    first = spread(tor, par)
    out = []
    for n, (i, T, ef) in enumerate(cases):
        c = describe(gs[i], T)
        if c is None or not c["rot30"] >= STRONG:
            continue
        rows = [{"case": 1, "id": i} | c]
        for j, g in gs.items():
            if j == i or g.step.values[-1] < T // STEP - 3 or g.step.values[0] > T // STEP - 16:
                continue
            if any(T - 3600 <= x <= T + 1800 for x in first.get(j, [])):
                continue
            q = describe(g, T)
            if q and q["rot30"] >= STRONG:
                rows.append({"case": 0, "id": j} | q)
        if len(rows) > 1:
            for r in rows:
                r |= {"set": n, "T": T, "ef": ef}
            out += rows
    return out


def firsts(tor, par):
    """Tornadoes of storms that had none in the hour before, whatever number the storm had."""
    out, last = [], {}
    for r in (tor[tor.id >= 0].sort_values("t").itertuples() if len(tor) else []):
        c = chain(r.id, par)
        if r.t - max(last.get(i, -1e18) for i in c) > 3600:
            out.append((r.id, r.t, r.ef))
        for i in c:
            last[i] = r.t
    return out


def fakes(gs, tor, level, par):
    """Quiet storms, at the moment their rotation (highest of 10 minutes) first reaches the level usual at a tornado."""
    bad = set(spread(tor, par))
    out = []
    for i, g in gs.items():
        if bad & set(chain(i, par)):
            continue
        r = g.p98ll.rolling(5, min_periods=1).max().values
        k = np.flatnonzero((r >= level) & (np.arange(len(r)) >= 22))
        # Only a true rise: never at the level before, also not in the first minutes that can't be judged.
        if len(k) and not (r[: k[0]] >= level).any():
            e = (float(g.id.values[k[0]]), float(g.t.values[k[0]]), -9)
            if e not in out:  # one storm under several numbers
                out.append(e)
    return out


def whole_day(r):
    """Did the day come whole enough? From the numbers of files alone: 795 storm files are a full day, 180 satellite files an hour."""
    return r["ps_files"] >= 700 and r["ps_bad"] <= 10 and r["glm_missing"] <= 0.05 * max(r["glm_files"] + r["glm_missing"], 1)


def days(part):
    """The part's days with their weights. No day may drop out silently: each needs its storms, or the proof that NOAA's files came and held none,
    or a line in missing.json saying why it's gone. Then the weights of its stratum are worked out again."""
    ds = [d for d in json.load(open(f"{HERE}/days.json"))["days"] if d["part"] == part]
    log = {r["day"]: r for r in map(json.loads, open(f"{HERE}/data/log-{part}.jsonl"))}
    named = json.load(open(f"{HERE}/missing.json")) if os.path.exists(f"{HERE}/missing.json") else {}
    raw = lambda d: f"{HERE}/data/obj/{d}.parquet"
    empty = lambda d: os.path.exists(raw(d)) and not len(pd.read_parquet(raw(d)).query("id >= 0"))
    have = lambda d: d in log and whole_day(log[d]) and (os.path.exists(f"{HERE}/data/trk/{d}.parquet") or empty(d))
    gone = [d["day"] for d in ds if d["day"] in named or not have(d["day"])]
    if set(gone) - set(named):
        raise SystemExit(f"days without data and without a reason in missing.json: {sorted(set(gone) - set(named))}")
    for s in {d["stratum"] for d in ds}:
        a, b = [d for d in ds if d["stratum"] == s], [d for d in ds if d["stratum"] == s and d["day"] not in gone]
        for d in b:
            d["weight"] *= len(a) / len(b)
    print(part, "days:", len(ds) - len(gone), "of", len(ds), "missing:", {d: named[d] for d in gone})
    return [d for d in ds if d["day"] not in gone]
