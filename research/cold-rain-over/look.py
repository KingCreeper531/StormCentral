"""First pass (RULE.md): `look.py <folder of cold-rain-lead's data> <page2.mjs>`: at each moment who has something over them, and what is on its way. Writes over.pkl; no outcome is looked at."""
import json, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../cold-rain-lead"))
from multiprocessing import Pool
import numpy as np, pandas as pd
import count, get
F = count.F
M = [m for m in json.load(open(f"{F}/moments.json")) if m["part"] != "squall"]
WARN = {k: get.shapes(F, k).rename(columns=dict(shape="shape_")) for k in ("TO", "SV", "FF", "SQ")}
def look(m):
    t, at = pd.Timestamp(m["t"]), count.P; d = count.attr(t)
    with tempfile.TemporaryDirectory() as q:
        json.dump(dict(now=int(t.timestamp() * 1000), rows=d.assign(valid=d.valid.dt.strftime("%Y-%m-%dT%H:%M:%SZ")).to_dict("records"), places=at.tolist()), open(f"{q}/i", "w"), default=str)
        subprocess.run(["node", sys.argv[2], f"{q}/i", f"{q}/o"], check=True); said = json.load(open(f"{q}/o"))
    if not said: return None
    f = count.air(t, at); now = np.any([count.holds(w, t, at) for w in WARN.values()], axis=0)
    return pd.DataFrame([dict(t=t, day=m["t"][:10], i=i, la=at[i, 0], lo=at[i, 1], f=f[i], low=bool(low), passing=passing, storms=storms) for i, low, passing, storms in said if f[i] < 50 and not now[i]])
if __name__ == "__main__":
    with Pool(4) as p: D = pd.concat([x for x in p.map(look, M, chunksize=4) if x is not None and len(x)], ignore_index=True)
    echo = D.storms.map(lambda s: bool(s) and all(x[1] for x in s)); quiet = D.low & (D.passing == 0)
    D["case"] = np.where(quiet & echo, "V", np.where(quiet & (D.storms.str.len() == 0), "U", "X")); D.to_pickle(f"{F}/over.pkl")
    print("before lightning and the freezing level:", D.case.value_counts().to_dict())
    for k in "VUX": q = D[D.case == k]; print(k, q.t.nunique(), "moments on", q.day.nunique(), "days")
