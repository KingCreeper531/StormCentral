"""Weak and far echo: which stations with rain does nobody's map show, and what did the radars have there?"""
from feat import *
FR=load(("practice","reach")); 
import collections
for lo,hi in((3,50),(50,100),(100,150),(150,200),(200,999)):
    A=collections.Counter(); n=0
    for x in FR:
        j,v,m,h,ag=tilts(x); r=ranks(x,h); q=r[0][:x.ns]; km=x.t["radar_km"]; i=np.flatnonzero(x.wet[:x.ns]&(km>=lo)&(km<hi)); n+=len(i); q=q[i]; b=np.where(q>=0,v[np.maximum(q,0)],-99); hs=x.noaa["hsr"][i]>=5; ba=x.noaa["base"][i]>=5
        A["hsr"]+=hs.sum(); A["base"]+=ba.sum(); A["raw best beam 5+"]+=(b>=5).sum(); A["raw 0 to 5"]+=((b>=0)&(b<5)).sum(); A["raw under 0"]+=((b>-90)&(b<0)).sum(); A["raw nothing"]+=(b<-90).sum(); A["can't see"]+=np.isnan(b).sum()+(r[0][i]<0).sum()
        any5=np.zeros(x.n,bool); any5[x.pt[(np.nan_to_num(v,nan=-99)>=5)&(h<90)]]=True; A["any radar 5+"]+=any5[i].sum(); top=np.zeros(x.n); np.maximum.at(top,x.pt,np.nan_to_num(np.nanmax(np.stack([x.c(k) for k in("v","vNAB","vN1B","vNBB","vN2B","vN3B")]),0),nan=-99)); A["any radar, any tilt 5+"]+=(top[i]>=5).sum()
    print(f"{lo}-{hi} km, {n} wet:",{k:round(100*int(c)/max(1,n)) for k,c in A.items()})
