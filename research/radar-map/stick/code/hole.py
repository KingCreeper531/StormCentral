"""Rain near the radar itself: the blind spot over the antenna. python3 hole.py"""
import sys; from stick import *
F=frames("practice"); r=[]; ids={}
for f in F:
    t=truth(f); a=dbzs(values("noaa:base",[f])[f["id"]][0]); h=dbzs(values("noaa:hsr",[f])[f["id"]][0]); b=dbzs(values("v1",[f])[f["id"]][0])
    for x in zip(t["radar_km"],t["wet"],a>=5,h>=5,b>=5,a>=15,t["id"]): r.append(x[:6]); ids[x[6]]=x[0]
r=np.array(r,float); print("stations within 2 / 3 / 5 km of their radar:",[sum(v<k for v in ids.values()) for k in(2,3,5)],"of",len(ids))
for lo,hi in((0,1),(1,2),(2,3),(3,5),(5,10),(10,20),(20,50),(50,100)):
    m=(r[:,0]>=lo)&(r[:,0]<hi)&(r[:,1]>0); q=m&(r[:,5]>0); print(f"{lo}-{hi} km: {int(m.sum())} wet reports, echo on NOAA base {100*r[m,2].mean():.0f}%, NOAA one-radar {100*r[m,3].mean():.0f}%, ours {100*r[m,4].mean():.0f}% | NOAA 15+ and rain: {int(q.sum())}, ours empty at {int((q&(r[:,4]==0)).sum())}")
