"""Pieces of volumes still being scanned: how many a volume has and how soon after each piece's own time it is there."""
import sys; sys.path.insert(0,"."); from s3 import *
import re,numpy as np
N=[];S=[];D=[]
for s in ("KTLX","KJAX","KOKX","KATX","KFTG","KMLB"):
    k=ls(CH,f"{s}/"); by={}
    for a,m,z in k:
        q=a.split("/"); t=dt.datetime.strptime(q[2][:15],"%Y%m%d-%H%M%S"); by.setdefault(q[1],[]).append((t,q[2],m,z))
    v=sorted(by.values(),key=lambda x:max(y[0] for y in x)); print(s,len(k),"pieces listed,",len(by),"volumes; newest",max(y[0] for y in v[-1]),len(v[-1]))
    for x in v[-6:-1]:
        x.sort(key=lambda y:y[1]); N.append(len(x)); S.append(sum(y[3] for y in x)/1e6); mm=[(y[2] if isinstance(y[2],dt.datetime) else dt.datetime.fromisoformat(str(y[2]).replace("Z","").split(".")[0])).replace(tzinfo=None) for y in x]; g=np.diff([m.timestamp() for m in mm]); D+=list(g[g>=0])
print("pieces a volume, middle",np.median(N),"most",max(N),"MB",np.median(S).round(1),"seconds between pieces, middle",np.median(D),"90%",np.percentile(D,90))
