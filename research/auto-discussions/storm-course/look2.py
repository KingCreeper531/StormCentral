import sys,numpy as np,pandas as pd
d=pd.read_pickle(sys.argv[1]+".pkl").reset_index(drop=True); d=d[d.kt.notna()&(d["last"]>=20)]; mi=1.609344
d["r"]/=mi; d["along"]/=mi; d["cross"]=d.cross.abs()/mi; d["mind"]/=mi
d["closer"]=(d.r-d.mind)
g=pd.cut(d.r,[5,7.5,10,12.5,15,20,30,60]); a=d[d.along<0]; ang=pd.cut(np.degrees(np.arctan2(-a.along,a.cross)),[0,10,20,30,45,90])
for nm,q in (("came within 10",a.mind<=10),("got 2+ mi closer",a.closer>=2),("got 5+ mi closer",a.closer>=5)):
    print("AWAY, followed 20+ min:",nm); print((pd.crosstab(g[a.index],ang,values=q,aggfunc="mean")*100).round(1).to_string())
print(pd.crosstab(g[a.index],ang))
print("AWAY by speed: got 2+ closer"); s=pd.cut(a.kt,[-1,3,5,8,10,15,20,30,200]); print((a.groupby(s,observed=True).agg(n=("r","size"),c2=("closer",lambda x:(x>=2).mean()*100),c5=("closer",lambda x:(x>=5).mean()*100),w10=("mind",lambda x:(x<=10).mean()*100))).round(1))
