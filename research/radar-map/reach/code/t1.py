from lab import *
FR=load(); print([x.id for x in FR])
f=FR[-1]; print(sorted(f.nm)); 
c=f.c; r=first(f,c("hmsl")); ok=r>=0
print("v1-like raw", np.c_[f.la[:5],f.lo[:5]], )
import json
P=json.load(open(ROOT+f"/maps/v1/{f.id}.pts.json")) if os.path.exists(ROOT+f"/maps/v1/{f.id}.pts.json") else json.load(open(H+f"/../../stick/maps/v1/{f.id}.pts.json"))
d=[];
for i,s in enumerate(f.t["id"]):
    if s in P and r[i]>=0: d.append((P[s][2]==BASE[f.ra[r[i]]][0], K.dbz(P[s][0])>0, c("v")[r[i]]- (K.dbz(P[s][0]))))
d=np.array(d,float); print("same radar",d[:,0].mean(),"same value where v1 has echo",np.abs(d[(d[:,1]>0)&(d[:,0]>0),2]).max() if (d[:,1]>0).any() else None)
for k in("cc1","topx4","blk0","bio4","rain4","ice4","elNAB","elN3B","tg"): x=c(k)[r[ok]]; print(k,np.nanpercentile(x,[1,25,50,75,99]).round(2))
