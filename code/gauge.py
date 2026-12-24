"""Do the rain gauges agree? Stations with 15 minutes of steady measured rain; the rain rate that each dBZ stands for (Z = 200 R^1.6). In the melting layer and below it. Learning moments, no NOAA map used for the check."""
import sys,json,gzip,os; sys.path.insert(0,"code"); import numpy as np; from band import zero,geo; import noaa
rows=[]; H,c,K=geo()
for i in open("data/L.ids").read().split():
    p=f"maps/S/{i}.v2.grid"
    if not os.path.exists(p): continue
    o=noaa.lev(np.fromfile(p,np.uint8).reshape(3500,7000)); b=noaa.read(f"raw/{i}/base.gz"); h=noaa.read(f"raw/{i}/hsr.gz"); z=zero(i); t=json.load(gzip.open(f"truth/{i}.json.gz"))
    for s in t["stations"]:
        r=s.get("rate"); L=s["line"][t["back"]-5:t["back"]+15]
        if not r or r<=0 or set(L)-{"r"}: continue
        j,k=round((54.995-s["lat"])*100),round((s["lon"]+129.995)*100)
        if c[j,k]<0: continue
        rows.append((H[j,k]-z[c[j,k]],r,*(float(np.nan_to_num(np.median(g[j-1:j+2,k-1:k+2]),nan=-99)) for g in(o,b,h))))
X=np.array(rows); ref=10*np.log10(200*X[:,1]**1.6); print(len(X),"steady rain gauges"); 
for a,b_ in((-9,-2),(-2,-1.4),(-1.4,-.9),(-.9,-.4),(-.4,.1),(.1,.8),(.8,3)):
    w=(X[:,0]>=a)&(X[:,0]<b_)&(X[:,2:]>=5).all(1); print("beam %+.1f to %+.1f km over 0 degrees: %3d gauges | map minus gauge, middle: ours %+.1f, base %+.1f, lowest %+.1f"%(a,b_,w.sum(),*(np.median((X[w,q]-ref[w])) if w.any() else np.nan for q in(2,3,4))))
