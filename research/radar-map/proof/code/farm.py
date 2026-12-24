"""Echo of 45 dBZ and more in ours where NOAA (both maps) shows under 20 within 3 km, on land in the US: how often did that place echo in 24 random scans (the habit table), and is it a clear-weather place? """
import json,os,sys,numpy as np; sys.path.insert(0,"../../../t"); from mrms import read
B=os.path.abspath("../.."); Q=json.load(open(B+"/stick/radars.json")); T={}; out=[]
def habit(la,lo):
    best=None
    for q in Q:
        dy=(la-q[2])*111.2; dx=(lo-q[3])*111.2*np.cos(np.radians((la+q[2])/2)); d=np.hypot(dx,dy)
        if d<230 and (best is None or d<best[0]): best=(d,q[0],np.degrees(np.arctan2(dx,dy))%360)
    if not best: return None
    d,s,az=best
    if s not in T: T[s]=np.fromfile(f"../data/tab/{s}.bin",np.uint8)[2*331200:3*331200].reshape(720,460)
    a,k=int(az*2),int(d); w=T[s][[(a+i)%720 for i in range(-3,4)]][:,max(0,k-2):k+3]; return s,round(d),int(w.max()),int(np.median(w))
from collections import defaultdict; S=defaultdict(list)
for f in json.load(open(B+"/stick-proof/frames.json"))["frames"]:
    i0=f["id"]; N=[]
    for q in("hsr","base"): v,o=read(f"{B}/stick-proof/maps/noaa/{i0}.{q}.grib2.gz"); N.append(v)
    m=np.maximum(*N)
    for k in("A+est","B+est"):
        z=np.load(f"{B}/proof/maps/{k}/{i0}.npz"); V=z["v"]; J,I=np.nonzero((V>=156)&(V<255)); la=float(z["lat0"])-J*.005; lo=float(z["lon0"])+I*.005; j=np.rint((o["lat1"]-la)/o["dj"]).astype(int); i=np.rint((lo-o["lon1"])/o["di"]).astype(int); x=np.full(len(j),-999.)
        for a in range(-3,4):
            for b in range(-3,4): x=np.maximum(x,m[np.clip(j+a,0,m.shape[0]-1),np.clip(i+b,0,m.shape[1]-1)])
        w=(x<20)&(la<49); g=defaultdict(list)
        for a,b,l in zip(la[w],lo[w],V[J[w],I[w]]): g[round(a*4)/4,round(b*4)/4].append((a,b,-32+(int(l)-2)/2))
        for c,p in g.items():
            if len(p)<4: continue
            a,b=np.mean([q[0] for q in p]),np.mean([q[1] for q in p]); S[k].append((i0,round(float(a),2),round(float(b),2),len(p),max(q[2] for q in p),habit(a,b)))
for k in S:
    print(k,len(S[k]),"places in 24 moments,",len({x[0] for x in S[k]}),"moments"); [print("  ",x) for x in sorted(S[k],key=lambda x:-x[3])[:60] if x[5] and x[5][2]>=30]
