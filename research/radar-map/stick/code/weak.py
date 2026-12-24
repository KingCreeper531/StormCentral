"""Weak echo: it rains, NOAA's base map has 5 to 15 dBZ, our first version shows nothing. What did the raw scan have there? python3 weak.py [how many]"""
import sys,collections; from stick import *; sys.path.insert(0,R+"/../../t"); from s3 import get,L3; import l3read as X
F=frames("practice"); ex=[]; n=0; hs=0
for f in F:
    t=truth(f); a,h,b=[dbzs(values(m,[f])[f["id"]][0]) for m in("noaa:base","noaa:hsr","v1")]; P=json.load(open(f"{R}/maps/v1/{f['id']}.pts.json")); K=json.load(open(f"{R}/keys/{f['id']}.json")); w=t["wet"]&(a>=5)&(a<15); m=w&(b<5); n+=int(w.sum()); hs+=int((m&(h>=5)).sum())
    ex+=[(f["id"],P[t["id"][i]][2],t["lat"][i],t["lon"][i],float(t["radar_km"][i]),K) for i in np.flatnonzero(m) if P.get(t["id"][i]) and t["radar_km"][i]>3]
    if m.any(): pass
print("wet stations with 5 to 15 dBZ on NOAA's base map:",n,"| ours shows nothing at (more than 3 km from the radar):",len(ex),"| NOAA's one-radar map shows echo at",hs,"of those empty in ours")
c=collections.Counter(); D={}; rng=np.random.default_rng(5); g=np.linspace(-1.5,1.5,7); yy,xx=np.meshgrid(g,g)
for i in rng.choice(len(ex),int((sys.argv+["70"])[1]),replace=False):
    f,s,la,lo,km_,K=ex[i]
    if (f,s) not in D:
        try: D[(f,s)]=X.read(get(L3+"/"+K[s]["N0B"][0]))
        except Exception: D[(f,s)]=None
    d=D[(f,s)]
    if d is None: c["damaged"]+=1; continue
    v=np.asarray(X.sample(d,la+yy.ravel()/111.2,lo+xx.ravel()/111.2/np.cos(np.radians(la))),float); v=np.where(np.isfinite(v),v,-99); r=float(np.median(v))
    c["raw 5 dBZ and more: the cleaning took it" if r>=5 else "raw has echo, but under 5 dBZ" if r>-30 else "raw scan empty there"]+=1
print(dict(c))
