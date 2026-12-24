"""Who are the tornadoes that can be compared, against all others? who.py PART"""
import pickle
import sys

import numpy as np
import pandas as pd

import sets as S

D = pickle.load(open(f"{S.HERE}/data/sets-{sys.argv[1]}.pkl", "rb"))
t = D["tor"].copy()
allt = {q["id"]: q for q in S.tornadoes()}
t["lat"], t["lon"] = [allt[e]["lat"] for e in t.event], [allt[e]["lon"] for e in t.event]
t["minutes"] = [(allt[e]["t1"] - allt[e]["t0"]) / 60 for e in t.event]
c = D["real"][D["real"].case == 1]
key = set(zip(c.day, c.id, c["T"]))
t["compared"] = [(a, b, x) in key for a, b, x in zip(t.day, t.id, t.t)]
h = (t.t / 3600 + t.lon / 15) % 24
g = {"tornadoes": np.ones(len(t), bool), "EF unknown": t.ef < 0, "EF0": t.ef == 0, "EF1": t.ef == 1, "EF2 and stronger": t.ef >= 2, "dark (19 to 7)": (h < 7) | (h >= 19),
     "west of 95 W": t.lon <= -95, "south of 35 N": t.lat < 35, "November to March": t.day.str[5:7].isin(["11", "12", "01", "02", "03"]), "10 minutes or longer": t.minutes >= 10}
print("| Of 100 | compared | the others |\n|---|---|---|")
for k, v in g.items():
    v = np.asarray(v)
    a, b = v[t.compared], v[~t.compared]
    print(f"| {k} | {a.sum() if k == 'tornadoes' else round(100 * a.mean())} | {b.sum() if k == 'tornadoes' else round(100 * b.mean())} |")
print("\nnot on a storm:", int((t.id < 0).sum()))
print(c[["age", "size", "rot30", "beam", "rate"]].describe().round(3).to_string())
