"""Which always-echo places are left on clear nights, and what the safety rule has to do with it. python3 wind2.py B <frame ...>"""
from final import *; import collections,contextlib,io
src=open(H+"/wind.py").read().split("tot={}")[0]; exec(src,globals()|{"__name__":"w"}) if False else None
z=np.load(H+"/../data/habit.npz"); sh=z["share"]
hb=np.nan_to_num(L.g("habit")); Pf=np.load(H+"/../data/F_ours.npy"); Pn=np.load(H+"/../data/F_ours_without_forecast.npy"); a=fin2(Pf)[1]; b=fin2(Pn)[1]; val=np.nan_to_num(L.g("val"),nan=-99); cl=np.ones(len(val),bool); cl[L.st]=False; T=S.T
print("habit unit max",hb.max())
none=np.ones(len(val),bool); M=pickle.load(open(H+"/../data/final.pkl","rb"))
for k in [k for k in M["ours"]["cols"] if k not in M["ours without forecast"]["cols"]]: none&=np.nan_to_num(L.g(k))<=(.05 if "p" in k.lower() else 5)
N=[]
for nm,lim in(("ours, no second look",0),("second look everywhere",999),("not where 75%+",75),("not where 60%+",60),("not where 50%+",50),("not where 40%+",40)):
    v=np.where((val>=15)&(a<5)&(hb<lim),np.maximum(a,b),a); S.add(nm,L.sp(v)); r=val[L.st]; q=none[L.st]&(r>=15); vs=v[L.st]; h=hb[L.st]
    print(f"{nm:26s} clear places 5+ {100*(v[cl]>=5).mean():.3f}% 20+ {100*(v[cl]>=20).mean():.3f}% | clear places that echo in 50%+ of scans ({int((cl&(hb>=50)).sum())}): 5+ {100*(v[cl&(hb>=50)]>=5).mean():.2f}% | storms the forecast missed: seen {100*(vs[q&T.wet]>=5).mean():.1f}% of {int((q&T.wet).sum())} | all stations rain {100*(vs[T.wet]>=5).mean():.2f} dry {100*(vs[~T.wet]<5).mean():.2f}")
for n in("noaa:base","noaa:hsr"): x=np.concatenate([np.nan_to_num(np.asarray(v,float),nan=-99) for v in [L.FR[i].noaa[n[5:]] for i in range(len(L.FR))]]); print(n,"clear places that echo in 50%+ of scans: 5+ %.2f%%"%(100*(x[cl&(hb>=50)]>=5).mean()))
