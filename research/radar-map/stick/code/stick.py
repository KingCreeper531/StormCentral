#!/usr/bin/env python3
"""The measuring stick: how often is a radar map right about what airport stations said at that minute?   See ../../SCORECARD.md
  python3 stick.py score  <map> [<map> ...]          each map, then every map against the first one
  python3 stick.py score  <map> --by distance,terrain,weather,case --thr 5 --around 0
  python3 stick.py fair                              the proof that the stick is fair (chance maps, spoiled maps)
A map is: noaa:base  noaa:hsr  noaa:comp  noaa:rate  v1  v1+noaa  or a path with {frame} in it, e.g. /x/mine/{frame}.npz
"""
import sys,os,json,gzip,glob,argparse,datetime as dt,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); R=os.path.normpath(H+"/.."); sys.path.insert(0,H)
SEE,NOT=0,255                                      # level 0 = looked, nothing there; 255 = can't see here; else dBZ = -32 + (level-2)/2
def dbz(l): l=np.asarray(l); return np.where(l==NOT,np.nan,np.where(l<2,-99.,-32+(l.astype(float)-2)/2))
def lev(v): return np.where(v<=-90,0,np.clip(np.round((v+32)*2)+2,2,254)).astype(np.uint8)

# ---------- maps ----------
class Grid:
    """v: rows from north to south, one level a cell; lat0/lon0: middle of the first cell; age: seconds before the frame's time, one number or a coarser grid over the same area"""
    def __init__(s,v,lat0,lon0,dlat,dlon,age): s.v,s.lat0,s.lon0,s.dlat,s.dlon,s.age=v,lat0,lon0,dlat,dlon,age
    def at(s,lat,lon,dy=0,dx=0):
        h,w=s.v.shape; j=np.floor((s.lat0-lat)/s.dlat+.5).astype(int)+dy; i=np.floor((lon-s.lon0)/s.dlon+.5).astype(int)+dx; ok=(j>=0)&(j<h)&(i>=0)&(i<w)
        return np.where(ok,s.v[np.clip(j,0,h-1),np.clip(i,0,w-1)],NOT).astype(np.uint8)
    def ages(s,lat,lon):
        if np.ndim(s.age)==0: return np.full(lat.shape,float(s.age))
        h,w=s.age.shape; H_,W_=s.v.shape; j=np.clip(((s.lat0+s.dlat/2-lat)/(s.dlat*H_)*h).astype(int),0,h-1); i=np.clip(((lon-s.lon0+s.dlon/2)/(s.dlon*W_)*w).astype(int),0,w-1); return s.age[j,i].astype(float)
    def around(s,lat,lon,km):
        """strongest level within km (can't see only if nothing there can be seen)"""
        ny=int(round(km/111.2/s.dlat)); best=np.zeros(lat.shape,np.uint8); seen=np.zeros(lat.shape,bool)
        for y in range(-ny,ny+1):
            nx=int(round(np.sqrt(max(0,km**2-(y*s.dlat*111.2)**2))/111.2/np.cos(np.radians(39))/s.dlon))
            for x in range(-nx,nx+1): a=s.at(lat,lon,y,x); seen|=a!=NOT; best=np.maximum(best,np.where(a==NOT,0,a))
        return np.where(seen,best,NOT).astype(np.uint8)
def read_grib(p,rate=False):
    sys.path.insert(0,R+"/../../t"); from mrms import read
    q,o=read(p); v=lev(q)
    if rate: v=np.where(q>0,lev(10*np.log10(300*np.maximum(q,.02)**1.4)),0).astype(np.uint8)
    v[q<=-998]=NOT
    if rate: v[q<0]=NOT
    return v,o
_f=None
def frames(which="practice"):
    global _f
    if _f is None: _f=json.load(open(R+"/frames.json"))["frames"]
    return [f for f in _f if f["set"]==which or which=="all"]
def load(m,f):
    """the map m at frame f, or None"""
    i=f["id"]
    if m.startswith("noaa:"):
        k=m[5:]; x=json.load(open(R+"/maps/noaa/index.json")).get(i,{}).get(k); p=f"{R}/maps/noaa/{i}.{k}.grib2.gz"
        if not x or not os.path.exists(p): return None
        v,o=read_grib(p,k=="rate"); return Grid(v,o["lat1"],o["lon1"],o["di"],o["dj"],x["age_s"])
    if m.endswith("+noaa"):
        a,b=load(m[:-5],f),load("noaa:base",f)
        return under(a,b,f) if a and b else None
    p=f"{R}/maps/v1/{i}.npz" if m=="v1" else m.replace("{frame}",i)
    if not os.path.exists(p): return None
    if p.endswith(".gz"): v,o=read_grib(p); t=dt.datetime(*o["time"]); return Grid(v,o["lat1"],o["lon1"],o["di"],o["dj"],(when(f)-t).total_seconds())
    z=np.load(p); age=z["age"] if "age" in z else 0
    return Grid(z["v"],float(z["lat0"]),float(z["lon0"]),float(z["dlat"]),float(z["dlon"]),age if np.ndim(age) else float(age))
def when(f): return dt.datetime.strptime(f["time"],"%Y-%m-%dT%H:%M:%SZ")
def under(a,b,f,far=200):
    """NOAA's map (b) under ours (a) where ours can't see or every radar of ours is more than `far` km away"""
    P=np.array([[s[1],s[2]] for s in working(f)]); g=.1; la=np.arange(b.lat0,b.lat0-b.dlat*b.v.shape[0],-g); lo=np.arange(b.lon0,b.lon0+b.dlon*b.v.shape[1],g); d=np.full((la.size,lo.size),1e9)
    for p in P: d=np.minimum(d,km(la[:,None],lo[None,:],p[0],p[1]))
    out=Comb(a,b,d,la,lo,far); return out
class Comb:
    def __init__(s,a,b,d,la,lo,far): s.a,s.b,s.d,s.la,s.lo,s.far=a,b,d,la,lo,far; s.dlat,s.dlon=a.dlat,a.dlon
    def use(s,lat,lon,v): return (v==NOT)|(s.d[np.clip(np.round((s.la[0]-lat)*10).astype(int),0,s.la.size-1),np.clip(np.round((lon-s.lo[0])*10).astype(int),0,s.lo.size-1)]>s.far)
    def at(s,lat,lon,*k): v=s.a.at(lat,lon,*k); return np.where(s.use(lat,lon,v),s.b.at(lat,lon),v)
    def ages(s,lat,lon): v=s.a.at(lat,lon); return np.where(s.use(lat,lon,v),s.b.ages(lat,lon),s.a.ages(lat,lon))
    def around(s,lat,lon,r): v=s.a.at(lat,lon); return np.where(s.use(lat,lon,v),s.b.around(lat,lon,r),s.a.around(lat,lon,r))
def km(la,lo,A,B): return 12742*np.arcsin(np.sqrt(np.sin(np.radians(A-la)/2)**2+np.cos(np.radians(la))*np.cos(np.radians(A))*np.sin(np.radians(B-lo)/2)**2))
def working(f):
    k=json.load(open(f"{R}/keys/{f['id']}.json")); return [[s[0],s[2],s[3]] for s in json.load(open(R+"/radars.json")) if k.get(s[0]) and k[s[0]]["N0B"][2]<=720]

# ---------- truth ----------
LAG=10     # minutes: rain a beam sees 1 to 2 km up reaches the ground and the sensor later. Measured with lag.py: every map fits the ground best about 10 minutes on
           # (rain 6 to 12, snow near 20). At the same minute an OLDER map scored better. So the ground is read 10 minutes after the frame's time, for every map alike.
KIND={"r":"rain","s":"snow","z":"ice or mixed","d":"drizzle, unknown","h":"hail"}
DIST=[(0,50),(50,100),(100,150),(150,200),(200,999)]
_t={}
def truth(f):
    if f["id"] in _t: return _t[f["id"]]
    d=json.load(gzip.open(f"{R}/truth/{f['id']}.json.gz")); pl=json.load(gzip.open(R+"/places.json.gz")); S=[s for s in d["stations"] if s["id"] in pl and s["line"][d["back"]+LAG]!="?"]
    c=np.array([s["line"][d["back"]+LAG] for s in S]); e=[[x!="." for x in s["line"][d["back"]:d["back"]+2*LAG+1] if x!="?"] for s in S]; wet=c!="."; lat=np.array([s["lat"] for s in S]); lon=np.array([s["lon"] for s in S]); g=lambda k:np.array([pl[s["id"]][k] for s in S])
    nd=np.full(len(S),1e9)
    for a,b in zip(lat[wet],lon[wet]): nd=np.minimum(nd,km(a,b,lat,lon))
    r=g("radar_km"); t=dict(id=np.array([s["id"] for s in S]),lat=lat,lon=lon,wet=wet,code=c,edge=np.array([any(x) and not all(x) for x in e]),back=d["back"],line=[s["line"] for s in S],clear=np.array([s["clear"] for s in S])==1,inten=np.array([s["inten"] for s in S]),ts=np.array([s["ts"] for s in S])==1,
        rate=np.array([np.nan if s["rate"] is None else s["rate"] for s in S]),near=~wet&(nd<=40),dist=np.searchsorted([50,100,150,200],r,side="right"),radar_km=r,relief=g("relief"),sea=g("sea"),block=np.floor(lat/2.5).astype(int)*1000+np.floor(lon/2.5).astype(int)+500,reports=d["storm_reports"])
    _t[f["id"]]=t; return t

# ---------- values of a map at the stations ----------
def files(m,f):
    i=f["id"]; tr=f"{R}/truth/{i}.json.gz"
    if m.startswith("noaa:"): return [tr,f"{R}/maps/noaa/{i}.{m[5:]}.grib2.gz"]
    if m.endswith("+noaa"): return files(m[:-5],f)+[f"{R}/maps/noaa/{i}.base.grib2.gz"]
    return [tr,f"{R}/maps/v1/{i}.npz" if m=="v1" else m.replace("{frame}",i)]
def cached(m,f,around):
    """name of the saved station values of this map: changes when the map's file, the truth or this program changes"""
    import hashlib
    q=files(m,f)
    if not all(os.path.exists(x) for x in q): return None
    return R+"/cache/"+hashlib.sha1("|".join([m,f["id"],str(around),"3",str(LAG)]+[f"{x}:{os.stat(x).st_mtime_ns}" for x in q]).encode()).hexdigest()[:20]+".npz"
_v={}
def values(m,F,around=0,spoil=None):
    out={}
    for f in F:
        k=(m,f["id"],around,None)
        if spoil is None and k in _v: out[f["id"]]=_v[k]; continue
        t=truth(f); c=cached(m,f,around)
        if c and os.path.exists(c) and spoil is None:
            z=np.load(c)
            if len(z["v"])==len(t["wet"]): out[f["id"]]=_v[k]=(z["v"],z["a"]); continue
        g=load(m,f)
        if g is None: continue
        v=g.around(t["lat"],t["lon"],around) if around else g.at(t["lat"],t["lon"]); r=(dbz(v),g.ages(t["lat"],t["lon"])); out[f["id"]]=r
        if spoil is None:
            _v[k]=r
            if c: os.makedirs(R+"/cache",exist_ok=True); np.savez(c,v=r[0].astype(np.float32),a=r[1].astype(np.float32))
    return out

# ---------- scores ----------
CUTS=np.arange(-10,61.); NB=1000
class Table:
    """all stations of all frames in one long table"""
    def __init__(s,F):
        T=[truth(f) for f in F]; s.F=F; cat=lambda k:np.concatenate([t[k] for t in T]); s.n=[len(t["wet"]) for t in T]
        for k in("wet","code","edge","clear","near","dist","relief","sea","rate","inten","ts","radar_km","lat","lon"): setattr(s,k,cat(k))
        s.frame=np.repeat(np.arange(len(F)),s.n); cases=[]; [cases.append(f["case"]) for f in F if f["case"] not in cases]; s.cases=cases; s.case=np.array([cases.index(f["case"]) for f in F])[s.frame]; s.kind=np.array([f["kind"] for f in F])[s.frame]
        s.block=np.unique(np.concatenate([t["block"]+i*10**7 for i,t in enumerate(T)]),return_inverse=True)[1]; nb=s.block.max()+1      # a block = one moment, 2.5 x 2.5 degrees; sorted by moment
        s.bcase=np.zeros(nb,int); s.bcase[s.block]=s.case; bf=np.zeros(nb,int); bf[s.block]=s.frame; s.part=[slice(int(np.searchsorted(bf,i)),int(np.searchsorted(bf,i,"right"))) for i in range(len(F))]; s._w=None
    def keep(s,m):
        for k in("wet","code","edge","clear","near","dist","relief","sea","rate","inten","ts","radar_km","lat","lon","frame","case","kind","block"): setattr(s,k,getattr(s,k)[m])
    def col(s,vals): return np.concatenate([vals[f["id"]][0] for f in s.F]),np.concatenate([vals[f["id"]][1] for f in s.F])
    def draws(s):
        """row 0: everything once. Then NB made-up repeats: whole storms are drawn first, then places inside them, so one big storm can't make a result look sure"""
        if s._w is None:
            r=np.random.default_rng(1); nb=len(s.bcase); W=np.zeros((NB+1,nb),np.float32); W[0]=1; B=[np.flatnonzero(s.bcase==c) for c in range(len(s.cases))]
            for i in range(1,NB+1):
                for c in r.integers(0,len(B),len(B)): W[i]+=np.bincount(r.choice(B[c],len(B[c])),minlength=nb)
            s._w=W
        return s._w
def dbzs(v): return np.nan_to_num(v,nan=-99.)
def curve(T,v,mask=None):
    """for every cut-off in CUTS and every repeat: share of wet stations with echo, share of dry ones without.
    Wet and dry are compared within the same moment (each moment's dry stations get the weight its wet ones have), so a map that only knows 'today is a rainy day' is worth nothing."""
    m=np.ones(len(v),bool) if mask is None else mask; W=T.draws(); nb,nc=len(T.bcase),len(CUTS); q=np.searchsorted(CUTS,dbzs(v),"right")       # how many cut-offs it reaches
    def H(k): h=np.bincount(T.block[k]*(nc+1)+q[k],minlength=nb*(nc+1)).reshape(nb,nc+1).astype(np.float32); return h
    hw,hd=H(m&T.wet),H(m&~T.wet); up=np.cumsum(hw[:,::-1],1)[:,::-1]; ws,w=up[:,1:],up[:,0]; d=hd.sum(1); dq=np.cumsum(hd,1)[:,:-1]; S=np.zeros((4,NB+1,nc)); N=np.zeros(NB+1)
    for p in T.part:
        a=W[:,p]@w[p]; b=W[:,p]@d[p]; ok=(a>0)&(b>0)
        if not ok.any(): continue
        N+=a*ok; S[0]+=(W[:,p]@ws[p])*ok[:,None]; S[1]+=(a*ok)[:,None]*(W[:,p]@dq[p])/np.maximum(b,1e-9)[:,None]
    N=np.maximum(N,1e-9)[:,None]; return 100*S[0]/N,100*S[1]/N
def at5(c,thr): i=int(np.searchsorted(CUTS,thr)); return c[0][:,i],c[1][:,i]
def even(c,r,thr):
    """both maps cut so that they show the same (the smaller) amount of false echo: how much rain does each one see? -> (this map, the other)"""
    i=int(np.searchsorted(CUTS,thr)); q=np.maximum(c[1][:,i],r[1][:,i]); f=lambda x:np.array([np.interp(q[k],x[1][k,i:],x[0][k,i:]) for k in range(len(q))]); return f(c),f(r)
def cutfor(c,q,thr):   # the (broken) cut-off at which a map shows that little false echo
    i=int(np.searchsorted(CUTS,thr)); return float(np.interp(q,c[1][0,i:],CUTS[i:]))
def shown(v,cut):      # share of 'shown' at a broken cut-off: between two cut-offs a station counts partly
    lo=np.floor(cut); a=cut-lo; v=dbzs(v); return (1-a)*(v>=lo)+a*(v>=lo+1)
def share(T,ok,mask):
    """plain share of these stations that are right, all moments alike; row 0 = as it is"""
    W=T.draws(); nb=len(T.bcase); f=lambda w:np.bincount(T.block[mask],weights=w[mask].astype(float),minlength=nb).astype(np.float32); return 100*(W@f(np.asarray(ok)))/np.maximum(W@f(np.ones(len(mask))),1e-9),int(mask.sum())
def ci(x): return np.percentile(x[1:],[2.5,97.5])
def sure(x): a,b=ci(x); return "+" if a>0 else "-" if b<0 else " "
def groups(T,by):
    if by=="distance": return [(f"{a} to {b} km from a radar" if b<900 else f"more than {a} km",T.dist==i) for i,(a,b) in enumerate(DIST)]
    if by=="terrain": return [("flat (under 200 m)",T.relief<200),("hills (200 to 500 m)",(T.relief>=200)&(T.relief<500)),("mountains (500 m and more)",T.relief>=500),("  mountains in the West",(T.relief>=500)&(T.lon<-104)),("  mountains, over 100 km out",(T.relief>=500)&(T.dist>=2))]
    if by=="edge": return [("rain began or ended within 10 min",T.edge),("no change within 10 min",~T.edge)]
    if by=="coast": return [("at the sea or a gulf (40 km)",T.sea>.05),("inland",T.sea<=.05),("near Canada (north of 47.5)",T.lat>47.5)]
    if by=="case": return [(c,T.case==i) for i,c in enumerate(T.cases)]
    if by=="kind": return [(k,T.kind==k) for k in dict.fromkeys(T.kind)]
WET=[("rain",lambda T:T.code=="r"),("  light rain",lambda T:(T.code=="r")&(T.inten==1)),("  moderate or heavy rain",lambda T:(T.code=="r")&(T.inten>=2)),("snow",lambda T:T.code=="s"),("ice or mixed",lambda T:T.code=="z"),("drizzle, or 'unknown' from the sensor",lambda T:T.code=="d")]
DRY=[("dry, clear sky (birds, clutter)",lambda T:T.clear&~T.wet),("dry, clouds, no rain within 40 km",lambda T:~T.clear&~T.wet&~T.near),("dry, but rain within 40 km",lambda T:T.near)]
def strength(T,v):
    """rain only, gauge (0.25 mm steps) from 5 min before to 10 min after: does more echo mean more rain, and how far off is the usual formula (300 R^1.4)?"""
    m=(T.code=="r")&(T.rate>0)&np.isfinite(v)&(v>-90); n=int(m.sum())
    if n<20: return dict(n=n)
    a,b=v[m],T.rate[m]; rk=lambda x:np.argsort(np.argsort(x,kind="stable")).astype(float); z=10*np.log10(300*b**1.4); hv=b>=6
    return dict(n=n,order=float(np.corrcoef(rk(a),rk(b))[0,1]),off=float(np.median(a-z)),heavy_n=int(hv.sum()),heavy_off=float(np.median((a-z)[hv])) if hv.sum()>=10 else None)

def report(maps,F,thr=5,around=0,by=("distance","terrain","weather","edge","coast","case"),seen=False,box=None,cases=None):
    if cases: F=[f for f in F if f["case"] in cases or f["id"] in cases]
    V={m:values(m,F,around) for m in maps}; ids=set.intersection(*[set(x) for x in V.values()]); F=[f for f in F if f["id"] in ids]
    for m,x in V.items():
        if len(x)>len(F): print(f"({m}: {len(x)} moments, only the {len(F)} that every map has are used)")
    if not F: print("no moment in common"); return
    T=Table(F); X={m:T.col(V[m]) for m in maps}; k=np.ones(len(T.wet),bool); ref=maps[0]; nm=lambda m:(os.path.basename(os.path.dirname(m))+" "+os.path.basename(m).replace("{frame}","").split(".npz")[0].split(".grib2")[0].strip("._-")).strip()[-20:] if "/" in m else m
    if seen: k&=~np.any([np.isnan(X[m][0]) for m in maps],axis=0)
    if box: k&=(T.lat>=box[0])&(T.lat<=box[1])&(T.lon>=box[2])&(T.lon<=box[3])
    if not k.all(): T.keep(k); X={m:(v[k],a[k]) for m,(v,a) in X.items()}; print(f"(only {k.sum()} of {len(k)} station reports"+(", where every map can see" if seen else "")+(f", box {box}" if box else "")+")")
    if T.wet.sum()<20 or (~T.wet).sum()<20: print("too few reports to say anything:",int(T.wet.sum()),"wet,",int((~T.wet).sum()),"dry"); return
    C={m:curve(T,X[m][0]) for m in maps}; A={m:at5(C[m],thr) for m in maps}; R_={m:(A[m][0]+A[m][1])/2 for m in maps}; show={m:dbzs(X[m][0])>=thr for m in maps}
    clear={m:share(T,~show[m],T.clear&~T.wet)[0] for m in maps}; near={m:share(T,~show[m],T.near)[0] for m in maps}; O={}
    print(f"\n{len(F)} moments, {len(T.cases)} storms, {len(T.wet)} station reports: {int(T.wet.sum())} with rain or snow falling, {int((~T.wet).sum())} dry.\nThe map shows something = {thr:g} dBZ or more"+(f" within {around} km" if around else " at the station")+". RIGHT: 50 = pure chance, about 90 = as good as a second rain sensor a few km away.")
    print(f"\nAS SHOWN\n{'map':22s}{'RIGHT':>7s} {'95% range':>13s}{'rain seen':>11s}{'dry right':>11s}{'clear sky':>11s}{'near rain':>11s}{'blind %':>9s}  age it states, min 10/50/90%")
    for m in maps: a,b=ci(R_[m]); g=np.percentile(X[m][1],[10,50,90])/60; print(f"{nm(m):22s}{R_[m][0]:7.1f} {a:6.1f}-{b:5.1f} {A[m][0][0]:10.1f}{A[m][1][0]:11.1f}{clear[m][0]:11.1f}{near[m][0]:11.1f}{100*np.isnan(X[m][0]).mean():9.1f}  {g[0]:.1f} / {g[1]:.1f} / {g[2]:.1f}")
    for m in maps[1:]:
        e,r=even(C[m],C[ref],thr); d=e-r; dr=R_[m]-R_[ref]; dc=clear[m]-clear[ref]; win=l=n=0
        for i in range(len(T.cases)):
            k=T.case==i
            if (k&T.wet).sum()<10: continue
            x,y=even(curve(T,X[m][0],k),curve(T,X[ref][0],k),thr); n+=1; win+=x[0]-y[0]>1; l+=x[0]-y[0]<-1
        v="WINS" if sure(d)=="+" and sure(dr)!="-" and sure(dc)!="-" else "LOSES" if sure(d)=="-" else "sees more at equal false echo, but as shown it is worse" if sure(d)=="+" else "no sure difference"+(", as shown it is worse" if sure(dr)=="-" else "")
        O[m]=dict(even=(e,r),right=dr,clear=dc,verdict=v); q=lambda x:"%+.1f (%+.1f to %+.1f)"%(x[0],*ci(x))
        print(f"\n{nm(m)} against {nm(ref)}: {v.upper() if v in('WINS','LOSES') else v}\n   rain seen at EQUAL FALSE ECHO ({100-max(A[m][1][0],A[ref][1][0]):.1f}% of dry stations): {e[0]:.1f}% against {r[0]:.1f}%, {q(d)}; better in {win}, worse in {l}, same in {n-win-l} storms\n   as shown: RIGHT {q(dr)}; empty under a clear sky {'%+.2f (%+.2f to %+.2f)'%(dc[0],*ci(dc))}; empty where it is dry near rain {q(near[m]-near[ref])}")
    head=f"\n{'':40s}{'reports':>7s} "+"".join(f"{nm(m)[-9:]:>10s}" for m in maps)
    if len(maps)>1: head+="  | rain seen at equal false echo, difference to "+nm(ref)+": "+", ".join(nm(m) for m in maps[1:])
    print(head+"\n(+ or -: surely better or worse than the first; few: under 40 reports)")
    for k in by:
        if k=="weather": continue
        print({"distance":"RIGHT by distance (reports = wet stations)","terrain":"RIGHT by land","coast":"RIGHT by coast","case":"RIGHT by storm","kind":"RIGHT by kind of weather","edge":"RIGHT at the edge of rain (here a sharp and fresh map shows)"}[k])
        for n,mask in groups(T,k):
            c=int((mask&T.wet).sum())
            if not c: continue
            G={m:curve(T,X[m][0],mask) for m in maps}; t={m:sum(at5(G[m],thr))/2 for m in maps}; s=f"{'  '+n:40s}{c:7d} "+"".join(f"{t[m][0]:9.1f}"+(" " if m==ref else sure(t[m]-t[ref])) for m in maps)
            if len(maps)>1:
                s+="  |"
                for m in maps[1:]: e,r=even(G[m],G[ref],thr); s+=f"  {e[0]-r[0]:+5.1f} {sure(e-r)}"
            print(s+("   few" if c<40 else ""))
    if "weather" in by:
        cut={m:(cutfor(C[m],max(A[m][1][0],A[ref][1][0]),thr),cutfor(C[ref],max(A[m][1][0],A[ref][1][0]),thr)) for m in maps[1:]}
        print("Of the stations with this, how many have echo on the map:")
        for n,qf in WET:
            mask=qf(T); c=int(mask.sum())
            if not c: continue
            t={m:share(T,show[m],mask)[0] for m in maps}; s=f"{'  '+n:40s}{c:7d} "+"".join(f"{t[m][0]:9.1f}"+(" " if m==ref else sure(t[m]-t[ref])) for m in maps)
            if len(maps)>1:
                s+="  |"
                for m in maps[1:]: d=share(T,shown(X[m][0],cut[m][0]),mask)[0]-share(T,shown(X[ref][0],cut[m][1]),mask)[0]; s+=f"  {d[0]:+5.1f} {sure(d)}"
            print(s+("   few" if c<40 else ""))
        print("Of the dry stations, how many are empty on the map:")
        for n,qf in DRY: mask=qf(T); t={m:share(T,~show[m],mask)[0] for m in maps}; print(f"{'  '+n:40s}{int(mask.sum()):7d} "+"".join(f"{t[m][0]:9.1f}"+(" " if m==ref else sure(t[m]-t[ref])) for m in maps))
    print("\nStrength, rain in the gauge at that moment (order: 1 = more echo always means more rain, 0 = no link; off: dB above the usual rain formula; only good for comparing maps):")
    for m in maps: s=strength(T,X[m][0]); print(f"  {nm(m):22s}{s['n']} stations"+(f", order {s['order']:.2f}, off {s['off']:+.1f} dB"+(f"; 6 mm/h and more: {s['heavy_n']} stations, off {s['heavy_off']:+.1f} dB" if s.get('heavy_off') is not None else "") if s["n"]>=20 else ""))
    return T,X,O
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument("what",choices=["score","fair"]); p.add_argument("maps",nargs="*"); p.add_argument("--thr",type=float,default=5); p.add_argument("--around",type=float,default=0); p.add_argument("--by",default="distance,terrain,weather,edge,coast,case"); p.add_argument("--exam",metavar="WHY",help="use the sealed storms; every use is written down in exam_uses.log")
    p.add_argument("--seen",action="store_true",help="only stations every map can see"); p.add_argument("--box",help="south,north,west,east"); p.add_argument("--only",help="storm or frame names, with commas")
    a=p.parse_args()
    if a.what=="fair": import fair; fair.main(); sys.exit()
    F=frames("practice")
    if a.exam: F=frames("exam"); open(R+"/exam_uses.log","a").write(f"{dt.datetime.now(dt.timezone.utc):%Y-%m-%d %H:%M} UTC | {' '.join(a.maps)} | {a.exam}\n")
    report(a.maps or ["noaa:base","v1","v1+noaa"],F,a.thr,a.around,a.by.split(","),a.seen,[float(x) for x in a.box.split(",")] if a.box else None,a.only.split(",") if a.only else None)
