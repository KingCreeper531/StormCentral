import sys; R="/tmp/claude-0/s/936160445225/scratchpad/sdw/research/severe-days"; sys.argv=[sys.argv[0],"told"]; sys.path.insert(0,R)
import json, datetime as dt, numpy as np, final, repair
from final import line; from learn import lat, lon, w; from score import climate, D0; from today import CLOSED
J=json.load(open(R+"/today-frozen.json")); clim=climate(final.T["any"],lat,lon,range(2000,2015)); T=np.load("truth-2026.npz")["any"]; Z=np.load("spc_2026_2026.npz")
P,Y,K,M=[],[],[],[]
for l in range(2,8):
    m=J["mapped"].get(str(l)); cols,own,to=[],None,None
    if m: cols=[repair.learn.NAMES.index(n) for n in m["names"]]; own,to=({(int(k[0]),int(k[1])):np.array(v) for k,v in m[x].items()} for x in("own","to"))
    P.append(line(J["correction"][str(l)],[repair.chances(l,repair.raw(CLOSED,l,clim,cols,own,to))]).astype("f4")); Y.append(T[np.array([(d-dt.date(2026,1,1)).days+l-1 for d in CLOSED])]); K.append(clim[np.array([(d+dt.timedelta(l-1)).timetuple().tm_yday-1 for d in CLOSED])])
    there={int(d):a for (d,q),a in zip(Z["same_key"],Z["same"]) if q==l}; M.append(np.array([there[(d-D0).days] for d in CLOSED]))
np.savez_compressed("/tmp/claude-0/s/936160445225/scratchpad/paper/all.npz",P=P,Y=Y,K=K,M=M,lat=lat,lon=lon,w=w,days=[str(d) for d in CLOSED])
P,Y,K,M=map(np.array,(P,Y,K,M)); l=2  # day 4
sk=1-(((P[l]-Y[l])**2)@w)/(((K[l]-Y[l])**2)@w); q=[i for i in range(len(CLOSED)) if (M[l][i]>=15).any() and (P[l][i]>=.15).any()]
o=sorted(q,key=lambda i:sk[i]); print(len(q),"median",CLOSED[o[len(o)//2]],round(float(sk[o[len(o)//2]]),3))
i=o[len(o)//2]
for k in range(6): print(k+2,"spc",sorted(set(M[k][i])),"ours max",round(float(P[k][i].max()),2),"n15",(P[k][i]>=.15).sum(),"hit",int(Y[k][i].sum()))
