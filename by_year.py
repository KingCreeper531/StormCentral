"""
How much of the radar could be read, by day and year; no outcome is read here.   python by_year.py <work folder of days.sh> <days.txt> <out.csv>
near volumes: asked, not there or unreadable at all, without the two lowest tilts (no rotation, no picture A)
rows at a first chance of 0.0112 and more: with the rotation numbers; at 0.02049 and more: with depth, A, W, any of the three
"""
import json
import os
import sys

import pandas as pd

w, listed, to = sys.argv[1:]
out = []
for day in open(listed).read().split():
    o = dict(day=day)
    q = json.load(open(f"{w}/looks/{day}.json"))
    o |= {"volumes": q["volumes"], "failures": q["broken"]}
    d = pd.read_parquet(f"{w}/looks/{day}.parquet")
    if len(d):
        d["ok"] = d["turn"].notna() if "turn" in d else False
        g = d.groupby(["site", "start"]).ok.any()
        o |= {"volumes seen": len(g), "volumes without rotation": int((~g).sum())}
    f = f"{w}/second-rows/{day}.parquet"
    if os.path.exists(f):
        d = pd.read_parquet(f, columns=["first", "t_vrot"])
        d = d[d["first"] >= 0.0112]
        o |= {"rows 0.0112": len(d), "with rotation": int(d.t_vrot.notna().sum())}
    f = f"{w}/ideas/{day}.parquet"
    if os.path.exists(f):
        d = pd.read_parquet(f)
        d = d[d["first"] >= 0.02049] if len(d) else d
        h = {c: d[c].notna() if c in d else pd.Series(False, d.index) for c in ("depth", "A", "W")}
        o |= {"rows 0.02049": len(d)} | {f"with {c}": int(x.sum()) for c, x in h.items()} | {"with any": int((h["depth"] | h["A"] | h["W"]).sum())}
    out.append(o)
d = pd.DataFrame(out).fillna(0)
d[d.columns[1:]] = d[d.columns[1:]].astype(int)
d.to_csv(to, index=False)
y = d.drop(columns="day").groupby(d.day.str[:4]).sum()
y.insert(0, "days", d.groupby(d.day.str[:4]).size())
print(y.T.to_string())
