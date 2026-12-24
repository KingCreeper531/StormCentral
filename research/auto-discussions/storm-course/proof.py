import sys,numpy as np,pandas as pd
d=pd.read_pickle(sys.argv[1]+".pkl").reset_index(drop=True); mi=1.609344
ac=d.cross.abs(); eta=np.where(d.along>=0,d.along/np.maximum(d.kt.fillna(0)*1.852/60,1e-9),-1); ah=d.along>=0
c=np.select([d.kt.isna()|(d.kt<1),ah&(ac<=10)&(eta<=60),d.kt<10,~ah&(d.r<=15*mi),~ah,ah&(ac<=10),eta<=60],["unknown","toward","slow","near","away","toward-late","pass"],"pass-late")
d["c"]=c; d["eta"]=eta; f=d[d["last"]>=45]
w=lambda k,n: 100*(1.96*np.sqrt(k*(1-k)/n))
t=pd.DataFrame({"n":d.groupby("c").size(),"share%":(d.groupby("c").size()/len(d)*100).round(1),"n45":f.groupby("c").size(),"came45%":(f.groupby("c").came.mean()*100).round(2),"came%":(d.groupby("c").came.mean()*100).round(2),"another strong%":(d.groupby("c").anyc.mean()*100).round(1)}); print(t.to_string())
print((f[f.c.isin(["away","toward","near"])].pivot_table(index="day",columns="c",values="came",aggfunc=["mean","size"])).round(3).to_string())
p=d[(d.c=="pass")&(d["last"]>=d.eta)&(d["last"]>0)].copy()
p["side"]=(p.pdx*-p.cross*p.uy+p.pdy*p.cross*p.ux)>0; p["ok"]=(p.mind-p.cross.abs()).abs()<=5*mi
print("pass followed",len(p),"of",(d.c=="pass").sum(),"within 5 mi",round(p.ok.mean()*100,1),"side",round(p.side.mean()*100,1)); print(p.groupby("day").agg(n=("ok","size"),ok=("ok","mean"),side=("side","mean")).round(3).to_string())
