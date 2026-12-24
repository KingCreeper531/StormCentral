import sys,numpy as np,pandas as pd
d=pd.read_pickle(sys.argv[1]+".pkl").reset_index(drop=True); mi=1.609344
d=d[d.kt.notna()&(d.along>=0)&(d.cross.abs()>10)]
d["eta"]=d.along/np.maximum(d.kt*1.852/60,1e-9)
# where the storm passes, seen from the place: left or right of its own path. place is right of track (cross>0) -> storm passes on the place's left
sx,sy=-d.cross*d.uy,d.cross*d.ux   # vector place -> closest point
d["side"]=(d.pdx*sx+d.pdy*sy)>0
d["M"]=d.cross.abs()/mi; d["m"]=d.mind/mi; d["err"]=d.m-d.M
f=d[(d["last"]>=d.eta)&(d.eta<=60)&(d["last"]>0)]
print("followed past the closest point",len(f),"of",(d.eta<=60).sum())
def q(x): return pd.Series(dict(n=len(x),med=x.err.median(),p10=x.err.quantile(.1),p90=x.err.quantile(.9),within5=(x.err.abs()<=5).mean()*100,within10=(x.err.abs()<=10).mean()*100,side=x.side.mean()*100,hit=(x.m<=6.2).mean()*100))
f["Mb"]=pd.cut(f.M,[6.2,8,10,12,15,20,30,45,60]); f["eb"]=pd.cut(f.eta,[-.1,10,20,30,45,60]); f["sp"]=pd.cut(f.kt,[-1,5,10,15,20,30,45,200])
for g in("Mb","eb","sp"): print(f.groupby(g,observed=True).apply(q,include_groups=False).round(1).to_string())
print(f.groupby(["eb","Mb"],observed=True).apply(q,include_groups=False).round(1).to_string())
