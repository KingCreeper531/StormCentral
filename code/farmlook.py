import sys,json,glob; sys.path.insert(0,"code"); import numpy as np,noaa
F=json.load(open("data/farm.json")); la=np.array([f[0] for f in F]); lo=np.array([f[1] for f in F]); X=[]; Q=[]
for p in glob.glob("pts/f*.json"):
    i=p[5:-5]; d=json.load(open(p)); m=np.fromfile(p[:-5]+".f32","<f4").reshape(-1,80)[:,:len(d["names"])]
    if X and names!=d["names"]: m=m[:,[d["names"].index(n) for n in names]]
    else: names=d["names"]
    A=[noaa.read(f"raw/{i}/{k}.gz") for k in("base","hsr")]; q=np.max([noaa.at(v,la+dy*.03,lo+dx*.03) for v in A for dy in range(-3,4) for dx in range(-3,4)],0); lowq=np.min([np.max([noaa.at(v,la+dy*.01,lo+dx*.01) for dy in(-1,0,1) for dx in(-1,0,1)],0) for v in A],0); X.append(m); Q.append(np.c_[q,lowq])
X=np.concatenate(X); Q=np.concatenate(Q); np.savez("data/farmX.npz",X=X,Q=Q,names=names); g=lambda n:X[:,names.index(n)]
dry=Q[:,0]<5; ok=np.isfinite(g("seen")); print("dry",(dry&ok).sum(),"storm 30+",((Q[:,1]>=30)&ok).sum())
s=g("seen"); print("dry: seen dBZ pct 50/90/99/max",np.nanpercentile(s[dry&ok],[50,90,99,100]))
for a,b in((20,35),(35,45),(45,80)):
    for nm,k in(("dry farm",dry),("NOAA 30+",Q[:,1]>=30)):
        m=k&ok&(s>=a)&(s<b); 
        if m.sum()<5: print(a,b,nm,m.sum()); continue
        print(a,b,nm,m.sum(),{n:np.round(np.nanpercentile(g(n)[m],[10,50,90]),2).tolist() for n in("m4","m12","m1Up","m4Up","cc4","ccl4","topx4","topx12","rain12","clu12","above")})
m=dry&ok&(s>=35); d=(s-g("m1Up"))[m]; print("dry 35+: low minus up",np.nanpercentile(d,[1,5,10,50])); m=(Q[:,1]>=35)&ok&(s>=35); print("storm 35+: low minus up",np.nanpercentile((s-g("m1Up"))[m],[50,90,95,99,99.7]),m.sum())
km=np.tile([f[3] for f in F],len(X)//len(F)); m=dry&ok&(s>=35)&((s-g("m1Up"))<15); print("dry strong and also in the upper beam:",m.sum(),"km",np.percentile(km[m],[10,50,90]) if m.any() else "")
