"""The five more moments a day (RULE.md): `more.py <data> <page2.mjs>`. First who has only echoes over them by the storm list alone, then HRRR's temperature where that is so. Writes more.pkl."""
import json, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../cold-rain-lead"))
from multiprocessing import Pool
import numpy as np, pandas as pd
import count, get, look
F = count.F
def said(t):
    d = count.attr(t)
    with tempfile.TemporaryDirectory() as q:
        json.dump(dict(now=int(t.timestamp() * 1000), rows=d.assign(valid=d.valid.dt.strftime("%Y-%m-%dT%H:%M:%SZ")).to_dict("records"), places=count.P.tolist()), open(f"{q}/i", "w"), default=str)
        subprocess.run(["node", sys.argv[2], f"{q}/i", f"{q}/o"], check=True); s = json.load(open(f"{q}/o"))
    return t, s if any(low and not p and st and all(x[1] for x in st) for _, low, p, st in s) else None
def table(x):
    t, s = x; at = count.P; f = count.air(t, at); now = np.any([count.holds(w, t, at) for w in look.WARN.values()], axis=0)
    return pd.DataFrame([dict(t=t, day=f"{t:%Y-%m-%d}", i=i, la=at[i, 0], lo=at[i, 1], f=f[i], low=bool(low), passing=p, storms=st) for i, low, p, st in s if f[i] < 50 and not now[i]])
if __name__ == "__main__":
    days = sorted({m["t"][:10] for m in look.M}); r = np.random.default_rng(20261232)
    T = [pd.Timestamp(d) + pd.Timedelta(minutes=int(288 * k + r.integers(0, 288))) for d in days for k in range(5)]
    get.iem(F, [dict(t=f"{t}") for t in T])
    with Pool(4) as p:
        S = [x for x in p.map(said, T, chunksize=8) if x[1]]; print(len(T), "moments;", len(S), "with such an echo and more of it on the way, at any temperature", flush=True)
        get.many(get.hrrr, F, sorted({f"{t.round('h')}" for t, _ in S}))
        D = pd.concat([x for x in p.map(table, S, chunksize=4) if len(x)], ignore_index=True)
    echo = D.storms.map(lambda s: bool(s) and all(x[1] for x in s)); quiet = D.low & (D.passing == 0)
    D["case"] = np.where(quiet & echo, "V", np.where(quiet & (D.storms.str.len() == 0), "U", "X")); D.to_pickle(f"{F}/more.pkl"); print(D.case.value_counts().to_dict())
    A = pd.concat([D, pd.read_pickle(f"{F}/over.pkl")]); V = A[A.case == "V"]; print("both together: V", len(V), "looks,", V.t.nunique(), "moments,", V.day.nunique(), "days")
