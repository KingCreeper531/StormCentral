"""Gauges in steady rain, in the melting layer: ours before and after. Learning moments."""
import sys,json,gzip; sys.path.insert(0,"code"); import numpy as np,noaa; from band import zero,geo
H,c,K=geo(); rows=[]
for i in open("data/L.ids").read().split():
    g=[noaa.lev(np.fromfile(f"maps/M/{i}.{v}.grid",np.uint8).reshape(3500,7000)) for v in("old","v2")]+[noaa.read(f"raw/{i}/{k}.gz") for k in("base","hsr")]; z=zero(i); t=json.load(gzip.open(f"truth/{i}.json.gz"))
    for s in t["stations"]:
        L=s["line"][t["back"]-5:t["back"]+15]; j,k=round((54.995-s["lat"])*100),round((s["lon"]+129.995)*100)
        if s.get("rate") is None or set(L)-{"r"} or c[j,k]<0: continue
        v=[float(np.nan_to_num(np.median(a[j-1:j+2,k-1:k+2]),nan=-99)) for a in g]
        if min(v)>=5: rows.append((H[j,k]-z[c[j,k]],s["rate"],*v))
A=np.array(rows); print(len(A),"gauges"); Z=lambda r:10*np.log10(200*max(r.mean(),.05)**1.6)
for nm,w in(("under the melting layer's height",A[:,0]<-1.6),("in it",(A[:,0]>-1.2)&(A[:,0]<.3)),("over it",A[:,0]>.6)):
    for lo,hi in((20,30),(30,60)):
        m=w&(A[:,2]>=lo)&(A[:,2]<hi); rate=lambda v:(10**(v/10)/200)**(1/1.6); print("%-34s ours was %d-%d dBZ, %3d gauges: measured %.1f mm/h; the maps mean: ours before %.1f, now %.1f, base %.1f, lowest %.1f"%(nm,lo,hi,m.sum(),A[m,1].mean(),*(rate(A[m,q]).mean() for q in(2,3,4,5))))
