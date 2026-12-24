"""By RULES-WINTER.md (c). A patch that NOAA's maps don't have: is it rain by the radar's own evidence? Correlation of 0.97 and more in the middle of its gates of 35 dBZ and more, in at least two scans of the same radar 4 to 15 minutes apart, or in a second radar's scan. python3: proof(id, time, lat, lon)"""
import sys,json,os; sys.path.insert(0,"code"); from net import *; import numpy as np,l3read as X
RAD={r[0][1:]:r for r in json.load(open("data/radars.json"))}; KA=4/3*6371.; os.makedirs("maps/proof",exist_ok=True)
def fetch(k):
    p="maps/proof/"+k
    if not os.path.exists(p):
        b=get(L3+"/"+k)
        if b is None: return None
        keep(p,b)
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
        half=np.degrees(6/max(km,6)); A=[(az+d)%360 for d in np.arange(-half,half,.25)]; K=np.arange(max(1,km-6),km+6,.25); v=np.array([[b["tab"][b["D"][b["lut"][int(a*10)%3600],min(b["D"].shape[1]-1,max(0,int(k/b["gate"])-b["first"]))]] for k in K] for a in A]); q=np.array([[c["tab"][c["D"][c["lut"][int(a*10)%3600],min(c["D"].shape[1]-1,max(0,int(k/c["gate"])-c["first"]))]] for k in K] for a in A]); az_=np.radians(np.array(A)-az)[:,None]; there=K[None]**2+km**2-2*K[None]*km*np.cos(az_)<=36; m=(np.nan_to_num(v,nan=-99)>=35)&there
        out.append((w[-8:],int(m.sum()),float(np.nanmedian(q[m])) if m.any() else np.nan))
    return km,out
def proof(time,la,lo):
    T=dt.datetime.strptime(time,"%Y-%m-%dT%H:%M:%SZ"); near=sorted(RAD,key=lambda s:np.hypot((RAD[s][2]-la)*111.2,(RAD[s][3]-lo)*111.2*np.cos(np.radians(la))))[:3]; R={s:looks(s,T,la,lo) for s in near}; good={s:sum(n>=4 and cc>=.97 for _,n,cc in o) for s,(_,o) in R.items()}; return max(good.values())>=2 or sum(g>0 for g in good.values())>=2,R

def zero_at(i,la,lo):
    """upper 0 degree level of the forecast over a place, km above the sea"""
    import eccodes
    g=eccodes.codes_new_from_message(open(f"raw/{i}/hrrr_zero2","rb").read()); v=eccodes.codes_get_values(g); c=np.load("data/cell.npy",mmap_mode="r")[int(round((54.995-la)*100)),int(round((lo+129.995)*100))]; return float(v[c])/1000 if c>=0 else None
def excuse(i,time,la,lo,noaa3):
    """Is it excused? All of: proven rain; every beam that proves it is under the melting layer, in rain (more than 1.6 km under the upper 0 degree level; not known outside the forecast's area: then by the nearest place it knows); NOAA's maps have nothing (under 5 dBZ) within 3 km, or ours would be 10 dB and more too strong."""
    good,R=proof(time,la,lo); why={s:(round(k),o) for s,(k,o) in R.items() if o}
    if not good: return False,("no proof",why)
    if noaa3>=5: return False,(f"NOAA has {noaa3} dBZ there: ours is too strong",why)
    z=zero_at(i,la,lo); d=0
    while z is None and d<8: d+=.25; z=next((q for q in(zero_at(i,la+a,lo+b) for a,b in((d,0),(0,d),(0,-d),(-d,0))) if q is not None),None)
    if z is None: return False,("no freezing level known",why)
    e=np.radians(.5); wet=[s for s,(k,o) in R.items() if sum(n>=4 and cc>=.97 for _,n,cc in o)]; over={s:round(RAD[s][4]/1000+KA*np.cos(e)/np.cos(e+R[s][0]/KA)-KA-z,2) for s in wet}; dry={s for s,h in over.items() if h<-1.6}; left={s:sum(n>=4 and cc>=.97 for _,n,cc in R[s][1]) for s in dry}
    ok=bool(left) and (max(left.values())>=2 or len(left)>=2); return ok,(("rain" if ok else "not under the melting layer"),"beam over the 0 degree level, km",over,why)
