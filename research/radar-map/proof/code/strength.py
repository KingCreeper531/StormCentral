"""Does more echo mean more rain? Order (rank) likeness between a map and the rain gauges, my own sums. height/venv/bin/python strength.py <stick folder> <set> <map path {frame}> ...
Gauge A: rain from 5 min before to 10 after (the stick's). Gauge B: one-minute archive, minutes 3 to 20 after. Ours also evened out over about 1 and 2 km, to see whether the finer grain is the reason."""
import sys,os,json,gzip,numpy as np; import importlib.util as iu
B=os.path.normpath(os.path.dirname(os.path.abspath(__file__))+"/../.."); S,which=sys.argv[1:3]; mp=sys.argv[3]; sys.argv=[sys.argv[0],S,which,"line"]
src=open(B+"/proof/code/own.py").read().split("rows=[]; used=[]")[0]; exec(src)
def patch(p,la,lo,n):
    z=np.load(p); v=z["v"]; j=np.rint((float(z["lat0"])-la)/float(z["dlat"])).astype(int); i=np.rint((lo-float(z["lon0"]))/float(z["dlon"])).astype(int); s=np.zeros(la.size); c=np.zeros(la.size)
    for y in range(-n,n+1):
        for x in range(-n,n+1): u=v[np.clip(j+y,0,v.shape[0]-1),np.clip(i+x,0,v.shape[1]-1)].astype(float); ok=u!=255; s+=np.where(ok&(u>=2),10**((-32+(u-2)/2)/10),0); c+=ok
    return np.where(s>0,10*np.log10(np.maximum(s,1e-9)/np.maximum(c,1)),-99.)
D={"A":[],"B":[]}
for f in F:
    p=mp.replace("{frame}",f["id"]); g={k:f"{B}/{S}/maps/noaa/{f['id']}.{k}.grib2.gz" for k in("base","hsr")}; q=f"{B}/proof/data/one/{f['id']}.json"
    if not os.path.exists(p) or not os.path.exists(g["base"]): continue
    d=json.load(gzip.open(f"{B}/{S}/truth/{f['id']}.json.gz")); st=[s for s in d["stations"]]; la=np.array([s["lat"] for s in st]); lo=np.array([s["lon"] for s in st]); V={"NOAA base":grib(g["base"],la,lo),"NOAA lowest beam":grib(g["hsr"],la,lo),"ours":patch(p,la,lo,0),"ours, 1 km":patch(p,la,lo,1),"ours, 2 km":patch(p,la,lo,2)}
    a=np.array([(s["rate"] or 0) if s["line"][d["back"]+10]=="r" else 0 for s in st],float); D["A"].append((f["case"],a,V))
    if os.path.exists(q):
        O=json.load(open(q)); b=[]
        for s in st:
            m=O.get(s["id"],{}); x=[m[str(k)][0] for k in range(3,21) if str(k) in m and m[str(k)][0] is not None]; t=[m[str(k)][1].strip().upper() for k in range(3,21) if str(k) in m]; b.append(sum(x)*25.4*60/18 if len(x)>=16 and sum(x)>0 and not any(z.startswith("S") for z in t) else 0)
        D["B"].append((f["case"],np.array(b),V))
rk=lambda x:np.argsort(np.argsort(x,kind="stable")).astype(float)
def rank(x): u,i=np.unique(x,return_inverse=True); c=np.cumsum(np.bincount(i)); return (c-(np.bincount(i)-1)/2)[i]
rg=np.random.default_rng(2)
for g in "AB":
    if not D[g]: continue
    cs=[]; R=[]; X={k:[] for k in D[g][0][2]}
    for c,a,V in D[g]:
        m=(a>0)&np.all([v>-90 for v in V.values()],0); cs+= [c]*m.sum(); R.append(a[m]); [X[k].append(V[k][m]) for k in X]
    cs=np.array(cs); R=np.concatenate(R); X={k:np.concatenate(v) for k,v in X.items()}; U=sorted(set(cs)); ix={c:np.flatnonzero(cs==c) for c in U}; dr=[np.concatenate([ix[U[j]] for j in rg.integers(0,len(U),len(U))]) for _ in range(600)]; r=lambda k,i:np.corrcoef(rank(X[k][i]),rank(R[i]))[0,1]; al=np.arange(len(R))
    print("gauge",g,len(R),"gauges with rain and echo on all maps,",len(U),"storms:",", ".join(f"{k} {r(k,al):.2f}" for k in X)); h=R>=10
    for k in("ours","ours, 1 km","ours, 2 km"):
        for n in("NOAA lowest beam","NOAA base"): q=[r(k,i)-r(n,i) for i in dr]; print("   %-11s - %-17s %+.2f (%+.2f to %+.2f)"%(k,n,r(k,al)-r(n,al),*np.percentile(q,[2.5,97.5])))
    if h.sum()>20: print("   10 mm an hour and more:",h.sum(),"gauges, middle echo:",{k:round(float(np.median(X[k][h])),1) for k in X})
