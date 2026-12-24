"""A patch that NOAA's maps don't have: is it rain by the radar's own evidence? Correlation of 0.97 and more in the middle of its gates of 35 dBZ and more, in at least two scans of the same radar 4 to 15 minutes apart, or in a second radar's scan. python3: proof(id, time, lat, lon)"""
import sys,json,os; sys.path.insert(0,"code"); from net import *; import numpy as np,l3read as X
RAD={r[0][1:]:r for r in json.load(open("data/radars.json"))}; KA=4/3*6371.; os.makedirs("maps/proof",exist_ok=True)
def fetch(k):
    p="maps/proof/"+k
    if not os.path.exists(p):
        b=get(L3+"/"+k)
        if b is None: return None
        open(p,"wb").write(b)
    try: return X.read(open(p,"rb").read())
    except Exception: return None
def looks(s,T,la,lo):
    r=RAD[s]; dy=(la-r[2])*111.2; dx=(lo-r[3])*111.2*np.cos(np.radians((la+r[2])/2)); km=float(np.hypot(dx,dy)); az=float(np.degrees(np.arctan2(dx,dy))%360); out=[]
    if km>230: return km,out
    ks={}
    for p in("N0B","N0C"):
        for t in sorted({(T+dt.timedelta(minutes=m)).replace(minute=0,second=0) for m in(-15,15)}):
            for x in ls(L3,f"{s}_{p}_{t:%Y_%m_%d_%H}"):
                a=ktime(x[0])
                if abs((a-T).total_seconds())<=900: ks.setdefault(x[0][-19:],{})[p]=x[0]
    for w in sorted(ks):
        if len(ks[w])<2: continue
        b,c=fetch(ks[w]["N0B"]),fetch(ks[w]["N0C"])
        if b is None or c is None: continue
        half=np.degrees(6/max(km,6)); A=[(az+d)%360 for d in np.arange(-half,half,.25)]; K=np.arange(max(1,km-6),km+6,.25); v=np.array([[b["tab"][b["D"][b["lut"][int(a*10)%3600],min(b["D"].shape[1]-1,max(0,int(k/b["gate"])-b["first"]))]] for k in K] for a in A]); q=np.array([[c["tab"][c["D"][c["lut"][int(a*10)%3600],min(c["D"].shape[1]-1,max(0,int(k/c["gate"])-c["first"]))]] for k in K] for a in A]); m=np.nan_to_num(v,nan=-99)>=35
        out.append((w[-8:],int(m.sum()),float(np.nanmedian(q[m])) if m.any() else np.nan))
    return km,out
def proof(time,la,lo):
    T=dt.datetime.strptime(time,"%Y-%m-%dT%H:%M:%SZ"); near=sorted(RAD,key=lambda s:np.hypot((RAD[s][2]-la)*111,(RAD[s][3]-lo)*88))[:3]; R={s:looks(s,T,la,lo) for s in near}; good={s:sum(n>=4 and cc>=.97 for _,n,cc in o) for s,(_,o) in R.items()}; return max(good.values())>=2 or sum(g>0 for g in good.values())>=2,R
