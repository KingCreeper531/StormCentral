"""Which map shows best what is there at this second? Truth: the airport radar's own scan of that second, which neither map uses. python3 now.py tune|test [field km pull]"""
import sys,json; from fl import *
S=sys.argv[1]; KM=float(sys.argv[2]) if len(sys.argv)>2 else 25.; PULL=float(sys.argv[3]) if len(sys.argv)>3 else .1
a=np.arange(-59.5,60,1.); X,Y=np.meshgrid(a,a); R0=np.hypot(X,Y); sub=[(-.25,-.25),(.25,.25),(-.25,.25),(.25,-.25)]
def mean(f):
    o=0;n=0
    for u,w in sub: v=db(f(X+u,Y+w)); o=o+np.where(np.isnan(v),0,np.maximum(v,0)); n=n+~np.isnan(v)
    return np.where(n>=2,o/np.maximum(n,1),np.nan)
def matched(A,T,m,t=30.):
    """both cut so that they cover as much ground as the truth's 30 dBZ: position and shape only, no matter how strong each map is"""
    k=int(((T>=t)&m).sum()); 
    if k<60: return None
    q=np.where(m,A,-1); c=np.partition(q.ravel(),-k)[-k]; B=(q>=max(c,.1)); Z=(T>=t)&m; return float((B&Z).sum()/(B|Z).sum())
def corr(A,T,k): return float(np.corrcoef(A[k],T[k])[0,1]) if k.sum()>200 and A[k].std()>0 and T[k].std()>0 else np.nan
def shift(A,T,m,far=9):
    """how far (km) the map has to be pushed to fit the truth best"""
    A=np.where(np.isnan(A),0,A); T=np.where(np.isnan(T),0,T); i=far; c=T[i:-i,i:-i]; k=m[i:-i,i:-i]; best=(-1,0,0); G={}
    for dy in range(-far,far+1):
        for dx in range(-far,far+1): b=A[i-dy:A.shape[0]-i-dy,i-dx:A.shape[1]-i-dx]; G[dx,dy]=np.corrcoef(b[k],c[k])[0,1] if b[k].std()>0 else -1
    (dx,dy)=max(G,key=G.get); g=G[dx,dy]; f=lambda l,r:0 if l is None or r is None or l-2*g+r>=0 else max(-.5,min(.5,.5*(l-r)/(l-2*g+r))); return dx+f(G.get((dx-1,dy)),G.get((dx+1,dy))),dy+f(G.get((dx,dy-1)),G.get((dx,dy+1))),g
rows=[]
for e in events(S):
    la,lo=e.m["lat"],e.m["lon"]
    for i in e.m["pick"]:
        z=e.tz[i]; te=z["t"]+8; T=mean(lambda x,y:gates(z,np.hypot(x,y),np.degrees(np.arctan2(x,y))%360)); m=(R0>8)&(R0<58)&~np.isnan(T)
        cur=[]
        for s in e.sites:
            q=[x for x in e.of(s) if x["put"]<=te and te-x["t"]<720]
            if q: cur.append(q[-1])
        if not cur or "noaa" not in z or len(z["noaa"])<2: continue
        ll=lambda x,y:(la+y/111.2,lo+x/111.2/np.cos(np.radians(la+y/111.2)))
        P=[polar(s,*ll(X,Y)) for s in cur]; own=np.argmin([height(s,k) for s,(k,_) in zip(cur,P)],0); far=np.min([k for k,_ in P],0)
        def ours(way):
            out=np.full(X.shape,np.nan)
            for j,s in enumerate(cur):
                if not (own==j).any(): continue
                M=motion(s,way,KM,PULL); rx=(lo-s["lon"])*111.2*np.cos(np.radians((la+s["lat"])/2)); ry=(la-s["lat"])*111.2
                def f(x,y):
                    k,az=polar(s,*ll(x,y)); xx=k*np.sin(np.radians(az)); yy=k*np.cos(np.radians(az)); xx,yy=back(M,xx,yy,te-s["t"]-8); return at_xy(s,xx,yy)
                out=np.where(own==j,mean(f),out)
            return out
        def noaa(p,move=None):
            n=e.noaa[z["noaa"][p]]; s=cur[np.bincount(own.ravel()).argmax()]; M=motion(s,move,KM,PULL) if move else None
            def f(x,y):
                if M is not None: k,az=polar(s,*ll(x,y)); u=k*np.sin(np.radians(az)); w=k*np.cos(np.radians(az)); uu,ww=back(M,u,w,te-n["t"]); x=x+uu-u; y=y+ww-w
                a_,b_=ll(x,y); j=np.round((n["lat0"]-a_)/n["d"]).astype(int); q=np.round((b_-n["lon0"])/n["d"]).astype(int); h,w=n["v"].shape; ok=(j>=0)&(j<h)&(q>=0)&(q<w); return np.where(ok,n["v"][np.clip(j,0,h-1),np.clip(q,0,w-1)],255)
            return mean(f)
        V={"noaa base":noaa("base"),"noaa hsr":noaa("hsr"),"ours":ours("stay"),"ours, one arrow":ours("build"),"ours, field":ours("field"),"noaa base, moved":noaa("base","field"),"noaa hsr, moved":noaa("hsr","field")}
        m&=~np.any([np.isnan(v) for v in V.values()],0)
        if ((T>=30)&m).sum()<60: continue
        mo=cur[np.bincount(own.ravel()).argmax()]["motion"].get("old"); mv=motion(cur[np.bincount(own.ravel()).argmax()],"one"); r=dict(ev=e.id,mode=e.m["ev"]["mode"],i=i,age=float(np.average([te-s["t"] for s in cur],weights=[(own==j).sum() for j in range(len(cur))])),nage={p:te-e.noaa[z["noaa"][p]]["t"] for p in z["noaa"]},far=float(np.median(far[m])),speed=float(np.hypot(*mv)) if mv is not None else None,rain=float((T[m]>=30).mean()),v={})
        for k,A in V.items():
            sx=shift(A,T,m); r["v"][k]=[corr(A,T,m),matched(A,T,m),*[int(x) for x in csi(A,T,20,m)],*[int(x) for x in csi(A,T,40,m)],float(np.hypot(sx[0],sx[1])),float((sx[0]*mv[0]+sx[1]*mv[1])/max(.1,np.hypot(*mv))) if mv is not None else None,sx[2]]
        rows.append(r)
    print(e.id,len(rows),flush=True)
json.dump(rows,open(H+f"/now_{S}.json","w"))
def table(rows):
    K=list(rows[0]["v"]); print(len(rows),"moments,",len({r["ev"] for r in rows}),"hours; age of our scan, min: %.1f"%(np.median([r["age"] for r in rows])/60),"of NOAA's files %.1f / %.1f"%tuple(np.median([r["nage"][p] for r in rows])/60 for p in("base","hsr")),"| speed m/s %.0f"%np.median([r["speed"] or 0 for r in rows]))
    print(f"{'map':20s}{'likeness':>9s}{'same place 30+ %':>18s}{'20+ %':>8s}{'40+ %':>8s}{'km off':>8s}{'km behind':>10s}{'min behind':>11s}{'likeness when pushed right':>28s}")
    for k in K:
        a=[r["v"][k] for r in rows]; f=lambda i:np.array([x[i] for x in a],float); u=[i for i,r in enumerate(rows) if r["speed"] and r["speed"]>=6]; b=np.array([a[i][7]*1000/rows[i]["speed"]/60 for i in u])
        print(f"{k:20s}{np.nanmean(f(0)):9.3f}{100*np.nanmean(f(1)):18.1f}{100*f(2).sum()/f(3).sum():8.1f}{100*f(4).sum()/max(1,f(5).sum()):8.1f}{np.median(f(6)):8.2f}{np.nanmedian(f(7)):10.2f}{np.median(b):11.1f}{np.nanmean(f(8)):28.3f}")
    ev=[r["ev"] for r in rows]; U=sorted(set(ev)); rng=np.random.default_rng(1); W=[np.concatenate([np.flatnonzero(np.array(ev)==U[j]) for j in rng.integers(0,len(U),len(U))]) for _ in range(1000)]
    def d(a,b,i): x=np.array([r["v"][a][i]-r["v"][b][i] for r in rows],float); q=[np.nanmean(x[w]) for w in W]; return "%+.3f (%+.3f to %+.3f)"%(np.nanmean(x),*np.percentile(q,[2.5,97.5]))
    for a,b in(("ours","noaa base"),("ours","noaa hsr"),("ours, field","ours"),("ours, one arrow","ours"),("ours, field","ours, one arrow"),("ours, field","noaa base"),("ours, field","noaa hsr"),("noaa base, moved","noaa base"),("noaa hsr, moved","noaa hsr"),("ours, field","noaa base, moved"),("ours, field","noaa hsr, moved")): print(f"{a+' - '+b:38s} likeness {d(a,b,0)}   same place 30+ {d(a,b,1)}")
if rows: table(rows)
