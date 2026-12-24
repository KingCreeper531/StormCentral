"""After the result, as information only: without the day that gives the most usable tornadoes, and the jumps dealt out 200 times instead of once."""
import json
import pickle
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd

import analyse as A
import stats

D = pickle.load(open(f"{A.S.HERE}/data/sets-closed.pkl", "rb"))
TOR = ["probtor", "beam", "size", "age"]
MAIN = {"A": ("real", A.ROT), "B": ("half", A.ROT[:-2]), "D": ("real", TOR)}


def dealt(x):
    k, seed = x
    s = A.swapped(D[MAIN[k][0]], seed).sort_values(["day", "set", "case"], ascending=[True, True, False])
    g = pd.factorize(s.day.astype(str) + "/" + s.set.astype(str))[0]
    return stats.fit(stats.prepare(s, ["jump"] + MAIN[k][1]), s.case.values, g)[0]


def without(k):
    s = D[MAIN[k][0]]
    top = s[s.case == 1].day.value_counts().index[0]
    return top, stats.clogit(A.keep(s[s.day != top]), ["jump"] + MAIN[k][1], 1000)


if __name__ == "__main__":
    r = {}
    with ProcessPoolExecutor(4) as ex:
        for k, (top, v) in zip(MAIN, ex.map(without, MAIN)):
            r[f"{k} without {top}"] = v
        for k in "AB":
            b = np.array(list(ex.map(dealt, [(k, i) for i in range(200)])))
            r[f"{k} dealt 200 times"] = {"middle": float(np.exp(b.mean())), "95 of 100 between": np.exp(np.quantile(b, [0.025, 0.975])).tolist()}
    h = D["half"]
    c = h.case == 1
    r["B, a jump in the half hour before, of 100"] = 100 * h.jump[c].mean()
    r["B, in the storm's earlier half hours, of 100"] = 100 * h.jump[~c].groupby([h.day[~c], h.set[~c]]).mean().mean()
    for k in ("real", "half"):
        s = D[k][D[k].case == 1]
        n = s.day.value_counts()
        w = D["days"].set_index("day").stratum
        r[f"{k}: days, tornadoes, of them on days with 15 or more"] = [len(n), len(s), int(n[w.loc[n.index].values == 3].sum())]
    d = D["days"].groupby("stratum").agg(days=("day", "size"), tornadoes=("tornadoes", "sum"), weight=("weight", "first"))
    r["day table"] = d.reset_index().to_dict("records")
    print(json.dumps(r, indent=1, default=float))
