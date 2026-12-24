"""Made AFTER the verdict, decides nothing: how many tornadoes became sets, and the main number with each swirl once and one line per spell. python after.py <work folder>"""
import numpy as np, pandas as pd, sys, json
W=sys.argv[1]
from final import load, text
from main import go, BASE
from sets import sets
o,why=sets(f"{W}/sets"); print("funnel", why, sum(why.values()))
d=load(*(f"{W}/{k}" for k in ("t2r.parquet","r.parquet","read.csv")))
p=d.name.str.extract(r"^(\w+)-(\d+)-(-?\d+)-(-?\d+)$"); d["px"]=p[2].astype(float); d["py"]=p[3].astype(float)
print("exact same names in >1 set:", d.name.duplicated().sum())
# same place, same radar, within 12 minutes and 15 km = perhaps the same swirl again
g=[]
r=d.reset_index(drop=True)
for (site,day),q in r.groupby(["site","spell"]):
    a=q[["zero","px","py","set","tor"]].to_numpy(float); ix=q.index
    for i in range(len(a)):
        for j in range(i):
            if a[i,3]!=a[j,3] and abs(a[i,0]-a[j,0])<=1200 and np.hypot(*(a[i,1:3]-a[j,1:3]))<=max(4,abs(a[i,0]-a[j,0])*0.03): g.append((ix[i],ix[j],bool(a[i,4]),bool(a[j,4])))
print("pairs perhaps the same swirl:",len(g), pd.Series([x[2]+x[3] for x in g]).value_counts().to_dict(),"(tornado swirls in the pair)")
drop={max(x[:2]) if not r.tor[max(x[:2])] else min(x[:2]) for x in g if not(x[2] and x[3])}
bad={r.set[x[0]] for x in g if x[2] and x[3]}
q=r.drop(index=list(drop)); q=q[~q.set.isin(bad)]
print("each swirl once:", text(go(q,"both",draws=2000)), "with own", text(go(q,"both",[*BASE,"own"],draws=2000)))
one=r[r.set.isin(r[r.tor].sort_values("zero").groupby("spell").sample(1,random_state=1).set)]
print("one line per spell:", text(go(one,"both",draws=2000)))
z=r.dropna(subset=["both"]); t=z[z.tor].set_index("set").both; m=z[~z.tor].groupby("set").both.mean()
k=t.index.intersection(m.index); print("sets",len(k),"tornado swirl above the mean of the others in", round(100*(t[k]>m[k]).mean()),"of 100")
for s in("deep","kdp"): print(s,"medians tornado / others",round(r[r.tor][s].median(),2),round(r[~r.tor][s].median(),2))
print("tornado swirls below the others' middle on both signs:", ((r[r.tor].deep<r[~r.tor].deep.median())&(r[r.tor].kdp<r[~r.tor].kdp.median())).sum(),"of",r.tor.sum())
say=((r.one=="shearline").astype(float)+(r.two=="shearline"))/2
print("shearline share", say[r.tor].mean(), say[~r.tor].mean())
