"""
Ideas 3 and 5 to 8: NOAA's version 3 and other chances together, by folds of days.

  python both.py <tables> <scores folder> <list of days>                       → <scores>/both and <scores>/shape
  python both.py <tables> <scores folder> <list of days> three                 → <scores>/three
  python both.py <tables> <scores folder> <list of days> wind <velocity.py's>  → <scores>/wind
  python both.py <tables> <scores folder> <list of days> last <velocity.py's>  → <scores>/last

both: one logistic curve on the two log odds, fitted on the days of the other folds. shape: small trees that start from that chance and
see the storm's shape, motion, the past of its rotation, and its neighbours. three: idea 1's chance is a third number of the curve.
wind: shape's trees also see the wind the radar measures; only the chance for wind is new, the others are shape's.
last: wind's trees on top of three's chance; hail is three's.
"""
import os
import sys

import lightgbm as lgb
import numpy as np
import pandas as pd
import pyarrow.parquet as pq
from sklearn.linear_model import LogisticRegression

import learn as L
import noaa as N
import train as T  # noqa: E402

SHAPE = """long wide thin filled across size speed unsteady turned slowed age size_change10 size_change20 size_change30 wide_change10 wide_change20
wide_change30 size_max30 wide_max30 near40 near100 nearest p98ll_near p98ll_rank maxll_near flash_near size_near offmean_right offmean_speed
maxll_max30 p98ll_max30 p98ll_mean30 p98ll_change20 p98ml_max30 p98ml_mean30 p98ml_change20 p98ll_over6 p98ll_over10 lja beam""".split()
SMALL = {"objective": "binary", "learning_rate": 0.03, "num_leaves": 7, "min_child_samples": 300, "feature_fraction": 0.4, "bagging_fraction": 0.7, "bagging_freq": 1, "lambda_l2": 50.0, "max_bin": 127, "verbose": -1, "seed": 0, "num_threads": 3}
ROUNDS = 150
odds = lambda p: np.log(np.clip(p, 0.02, 99.5) / (100 - np.clip(p, 0.02, 99.5)))


def main(tables, scores, listed, what="", speed=""):
    need = [f"{scores}/past"] + [f"{scores}/all"] * (what in ("three", "last")) + [speed] * (what in ("wind", "last"))
    days = [d for d in N.there(tables, listed, 3) if all(os.path.exists(f"{f}/{d}.parquet") for f in need)]
    parts, size = [], {}
    for d in days:
        q = pq.read_table(f"{tables}/{d}.parquet", columns=["_3hail", "_3wind", *(c for c, _ in L.TARGETS.values()), *SHAPE]).to_pandas()
        q = pd.concat([q, pd.read_parquet(f"{scores}/past/{d}.parquet").add_prefix("m_")], axis=1)
        if what in ("three", "last"):
            q = pd.concat([q, pd.read_parquet(f"{scores}/all/{d}.parquet").add_prefix("a_")], axis=1)
        if what in ("wind", "last"):
            q = pd.concat([q, pd.read_parquet(f"{speed}/{d}.parquet")], axis=1)
        size[d] = len(q)
        parts.append(q[q._3hail.notna()].assign(day=d))
    q = pd.concat(parts)
    row, day = q.index.to_numpy(), q.day.to_numpy()
    fold = np.array([T.fold(d) for d in days])[pd.Categorical(day, days).codes]
    out = {"three": {}} if what == "three" else {what: {}} if what in ("wind", "last") else {"both": {}, "shape": {}}
    see = SHAPE + [c for c in q if c.startswith(("v_", "v0_"))]
    for k, (c, m) in L.TARGETS.items():
        if what in ("wind", "last") and k != "wind":
            continue
        y = (q[c] <= m).to_numpy()
        noaa = q["_3wind" if k == "wind" else "_3hail"].to_numpy()
        mine = q["m_" + k].to_numpy()  # a handful of rows weren't matched: NOAA's own number there
        z = np.stack([odds(noaa), odds(np.where(np.isnan(mine), noaa, mine))] + ([odds(q["a_" + k].to_numpy())] if what in ("three", "last") else []), 1)
        a, b = np.zeros(len(q)), np.zeros(len(q))
        for f in range(5):
            may, now = np.isin(day, [d for d in days if T.apart(d, f)]), fold == f
            lr = LogisticRegression(alpha=1e-6).fit(z[may], y[may])
            start = lr.decision_function(z)
            a[now] = start[now]
            if what != "three":
                x = q[see].to_numpy(np.float32)
                g = lgb.train(SMALL, lgb.Dataset(x[may], y[may].astype(np.float32), init_score=start[may], feature_name=see), ROUNDS)
                b[now] = start[now] + g.predict(x[now], raw_score=True)
                if f == 0:
                    i = g.feature_importance("gain")
                    print("\n", k, " ".join(f"{see[j]}:{100 * i[j] / i.sum():.0f}" for j in np.argsort(-i)[:14]))
            print(k, "fold", f, "weights NOAA, mine:", lr.coef_[0].round(2), end=" | " if f < 4 else "\n")
        for name, v in {"both": a, "shape": b, "three": a, "wind": b, "last": b}.items():
            if name in out:
                out[name][k] = 100 / (1 + np.exp(-v))
    for name, v in out.items():
        os.makedirs(f"{scores}/{name}", exist_ok=True)
        r = pd.DataFrame(v).astype(np.float32)
        for d in days:
            i = day == d
            o = pd.DataFrame(np.full((size[d], 3), np.nan, np.float32), columns=list(L.TARGETS))
            o.iloc[row[i], [list(L.TARGETS).index(k) for k in v]] = r.to_numpy()[i]
            if name in ("wind", "last"):
                o[["hail1", "hail2"]] = pd.read_parquet(f"{scores}/{'shape' if name == 'wind' else 'three'}/{d}.parquet")[["hail1", "hail2"]]
            o.to_parquet(f"{scores}/{name}/{d}.parquet")


if __name__ == "__main__":
    main(*sys.argv[1:])
