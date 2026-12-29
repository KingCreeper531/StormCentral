"""
The frozen package of RADAR-ONLY.md: both lists for days outside `teach`, and the two packages beside them that decide nothing.

  python frozen.py beside  <work> <rows> <folder of without.py> <folder of ideas.py>                 on `teach`, left-out folds: the package without networks A and W, and A and W alone
  python frozen.py learn   <work> <rows> <folder of without.py> <folder of ideas.py>                 → frozen/step.json: the three steps, each learned once on all of `teach`
  python frozen.py chances <rows> <folder of first.py> <days.txt>                                    → chances/<day>.npy there, for days that have none (the mean of the five models)
  python frozen.py second  <rows> <second-rows>[,…] <folder of the second-fold models> <days.txt> <out>      → <out>/second/<day>.parquet
  python frozen.py lists   <rows> <out of `second`> <folder of ideas.py> <days.txt> <out>            → without, with, no-networks, networks-only .parquet for gain.py
  python frozen.py sums    [check]                                                                   frozen/SHA256 over everything the lists run on

`second` and `lists` read no outcome and run on any day may_read() allows. On a day of `teach` the first step, "without", A and W speak by the fold that hasn't
learned from it, elsewhere by the mean of the five. OUTSIDE=1 (which_days.py) treats a day of `teach` like any other, to try that way too.
"""
import glob
import hashlib
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import importlib

import rows as R
import stand_in as S
import which_days as D
import train as T
from ideas import KM, NUMBERS, READING
from second_rows import TURN

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "frozen")
NETS = ["A", "W"]
PACKS = {"with": NUMBERS, "no-networks": [n for n in NUMBERS if n not in NETS], "networks-only": NETS}
COUNTING = 0.0492
C = ["day", "t", "lat", "lon", "east", "north", "score", "id"]
lo = lambda p: np.log(np.clip(p, 1e-5, 1 - 1e-5) / (1 - np.clip(p, 1e-5, 1 - 1e-5)))


def scale(x, q):
    m, w = np.array(q["middle"]), np.array(q["width"])
    return np.nan_to_num(np.clip((x - m) / np.where(w > 0, w, 1.0), -3, 3), nan=0.0)


def one_second(a):
    import lightgbm as lgb
    from without import USE

    day, folder, looks, models, out = a
    f = [f"{q}/{day}.parquet" for q in looks if os.path.exists(f"{q}/{day}.parquet")]
    assert len(f) == 1, (day, f)
    d = pd.read_parquet(f[0])
    if not len(d):
        return day, 0
    d["t_rise"], d["t_both"] = d.t_vrot - d.t_mean30, np.minimum(d.t_vrot, d.t_vrot2)
    d["c_range"] = pd.read_parquet(f"{folder}/{day}.parquet", columns=["c_range"]).c_range.to_numpy()[d.row]
    x = d[USE].to_numpy(np.float32)
    x[:, 0] = lo(d["first"].to_numpy(float))
    k = [T.fold(day)] if day in D.TEACH else range(5)
    d["second"] = np.mean([lgb.Booster(model_file=f"{models}/second-fold{f}.txt").predict(x, num_threads=1) for f in k], 0)
    d[["row", "first", "second"]].to_parquet(f"{out}/second/{day}.parquet", index=False)
    return day, len(d)


def one_list(a):
    day, folder, second, ideas, steps = a
    f = f"{second}/second/{day}.parquet"
    if not os.path.exists(f):
        return None
    w = pd.read_parquet(f)
    q = S.J.at_tornado(pd.read_parquet(f"{folder}/{day}.parquet", columns=["storm", "t", "lat", "lon", "east", "north"]).iloc[w.row].reset_index(drop=True))
    q = q.assign(row=w.row, day=day, t=q.t + R.CALC_S, id=q.storm.astype(str), score=lo(w.second.to_numpy(float)))
    out = {"without": q[C]}
    f = f"{ideas}/{day}.parquet"
    x = pd.read_parquet(f, columns=["row", *NUMBERS, "lat31", "lon31"]) if os.path.exists(f) else None
    on = ((w["first"] >= READING) & (w.second >= COUNTING)).to_numpy()
    if x is not None:
        x = q[["row"]].merge(x, on="row", how="left", validate="one_to_one")
    for name, s in steps.items():
        n = q.copy()
        if x is not None and on.any():
            v = q.score.to_numpy().copy()
            v[on] += scale(x[s["numbers"]].to_numpy(float)[on], s) @ np.array(s["weights"])
            n["score"] = v
            k = on & x.lat31.notna().to_numpy()
            n.loc[k, "lat"], n.loc[k, "lon"] = x.lat31[k], x.lon31[k]
        out[name] = n[C]
    return out


def files():
    """Everything the lists run on: this folder's code and models, and each project file its modules were loaded from."""
    for m in ("read", "nets", "ideas", "second_rows", "without", "first", "get_lists", "pack", "files", "zero"):
        try:
            importlib.import_module(m)
        except SystemExit:
            pass
    top = os.path.realpath(os.path.join(HERE, ".."))
    got = {os.path.realpath(m.__file__) for m in list(sys.modules.values()) if getattr(m, "__file__", None) and os.path.realpath(m.__file__).startswith(top)}
    got |= {os.path.realpath(f) for p in ("radar-only/*.py", "radar-only/*.sh", "radar-only/decode.ts", "radar-only/frozen/*", "tornado-ahead/nets2/A?.pt", "tornado-warned/nets/?.pt", "tornado-look/radars.json", "tornado-proof/radar-only-days/*.txt", "tornado-scans/place-setting.json") for f in glob.glob(os.path.join(top, p))}
    # Loaded by path, so not among the modules under their own names.
    got |= {os.path.join(top, f) for f in ("tornado-ahead/read.py", "tornado-ahead/learn.py", "tornado-warned/read.py", "tornado-warned/learn.py", "tornado-warned/look.py", "tornado-warned/level2.py", "tornado-scans/place_read.py", "tornado-so-far/past.py", "tornado-moves/measure.py", "tornado-proof/judge.py", "tornado-proof/prepare.py", "tornado-proof/gain.py")}
    return top, sorted(f for f in got if not f.endswith("frozen/SHA256"))


if __name__ == "__main__":
    what, *a = sys.argv[1:]
    if what in ("beside", "learn"):
        W = importlib.import_module("with")
        data = W._d = W.Data(*a)
        q = data.q[data.on]
        y = q.y.to_numpy(float)
        old = W.marks(data, data.q, data.base, data.q.y.to_numpy(bool))[0]
        steps = {}
        for name, cols in PACKS.items():
            x = q[cols].to_numpy(float)
            n, score, right, s, w, loss = W.lists(data, x, q.ahead.to_numpy(float), q.side.to_numpy(float))
            if what == "beside":
                r, still = W.marks(data, n, score, right)[0], W.marks(data, data.q, score, data.q.y.to_numpy(bool))[0]
                print(f"{name}: strength {s:g}, right {r[1].sum():.0f} to {old[1].sum():.0f}, {r[1].sum() - old[1].sum():+.0f}; marks at today's place {still[1].sum() - old[1].sum():+.0f}", flush=True)
            else:
                z, m, b = W.scaled(x, np.ones(len(x), bool))
                steps[name] = {"numbers": cols, "strength": s, "middle": m.tolist(), "width": b.tolist(), "weights": W.fit(z, data.base[data.on], y, s).tolist()}
                print(name, s, dict(zip(cols, np.round(steps[name]["weights"], 3))))
        if what == "learn":
            os.makedirs(OUT, exist_ok=True)
            json.dump(steps, open(f"{OUT}/step.json", "w"), indent=1)
    elif what == "chances":
        import read as V

        folder, first, listed = a
        os.makedirs(f"{first}/chances", exist_ok=True)
        for d in D.may_read(open(listed).read().split()):
            if d not in D.TEACH and not os.path.exists(f"{first}/chances/{d}.npy"):
                np.save(f"{first}/chances/{d}.npy", V.chances(first, d, pd.read_parquet(f"{folder}/{d}.parquet")).astype(np.float32))
    elif what == "second":
        folder, looks, models, listed, out = a
        os.makedirs(f"{out}/second", exist_ok=True)
        with Pool(4) as p:
            r = p.map(one_second, [(d, folder, looks.split(","), models, out) for d in D.may_read(open(listed).read().split())])
        print(len(r), "days", sum(n for _, n in r), "rows")
    elif what == "lists":
        folder, second, ideas, listed, out = a
        os.makedirs(out, exist_ok=True)
        steps = json.load(open(f"{OUT}/step.json"))
        with Pool(4) as p:
            r = [x for x in p.map(one_list, [(d, folder, second, ideas, steps) for d in D.may_read(open(listed).read().split())]) if x]
        for name in ("without", *PACKS):
            q = pd.concat([x[name] for x in r], ignore_index=True)
            q.to_parquet(f"{out}/{name}.parquet", index=False)
            print(name, len(q), "rows", hashlib.sha256(np.round(q[["t", "lat", "lon", "score"]].to_numpy(float), 5).tobytes()).hexdigest()[:16])
    elif what == "sums":
        top, got = files()
        now = {os.path.relpath(f, top): hashlib.sha256(open(f, "rb").read()).hexdigest() for f in got}
        if a == ["check"]:
            was = dict(reversed(l.split("  ", 1)) for l in open(f"{OUT}/SHA256").read().splitlines())
            bad = [f for f in {*now, *was} if now.get(f) != was.get(f)]
            print("all the same" if not bad else f"NOT the same: {bad}")
            raise SystemExit(bool(bad))
        open(f"{OUT}/SHA256", "w").write("".join(f"{h}  {f}\n" for f, h in sorted(now.items())))
        print(len(now), "files", hashlib.sha256(open(f"{OUT}/SHA256", "rb").read()).hexdigest())
