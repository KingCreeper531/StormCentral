"""Fast tests at the points: everything extract.py and sat.py saved, NOAA's values, the stick's own scores."""
import os,sys,json,glob,warnings,numpy as np
warnings.filterwarnings("ignore")
H=os.path.dirname(os.path.abspath(__file__)); ROOT=H+"/../../stick-reach"; sys.path.insert(0,ROOT+"/code"); import stick as K
BASE=json.load(open(ROOT+"/radars.json"))
class Fr:
    """one moment: pts (stations first, then places in clear dry weather), pairs = one row per point and radar"""
    def __init__(s,f):
        s.f=f; s.id=f["id"]; z=np.load(H+f"/../data/x/{s.id}.npz"); s.pt,s.ra,s.A=z["pt"],z["ra"],z["A"].astype(np.float32); s.nm={n:i for i,n in enumerate(z["names"])}; s.la,s.lo,s.ns=z["la"],z["lo"],int(z["ns"]); s.n=len(s.la); s.live=z["live"]
        s.tpt,s.tra,s.TA=z["tpt"],z["tra"],z["TA"].astype(np.float32); s.tn={n:i for i,n in enumerate(z["tnames"])}; s.t=K.truth(f); assert len(s.t["wet"])==s.ns
        p=H+f"/../data/sat/{s.id}.npz"; s.sat={k:v for k,v in np.load(p).items()} if os.path.exists(p) else None
        q=H+f"/../data/noaa/{s.id}.npz"
        if not os.path.exists(q):
            os.makedirs(os.path.dirname(q),exist_ok=True); d={}
            for k in("base","hsr","comp"):
                g=K.load("noaa:"+k,f)
                if g: d[k]=K.dbz(g.at(s.la,s.lo)).astype(np.float32); d[k+"max4"]=K.dbz(g.around(s.la,s.lo,4)).astype(np.float32)
            np.savez(q,**d)
        s.noaa=dict(np.load(q)); s.wet=np.r_[s.t["wet"],np.zeros(s.n-s.ns,bool)]
    def c(s,k): return s.A[:,s.nm[k]] if k in s.nm else np.full(len(s.pt),np.nan,np.float32)
    def tc(s,k): return s.TA[:,s.tn[k]] if k in s.tn else np.full(len(s.tpt),np.nan,np.float32)
def load(sets=("practice",),only=None): return [Fr(f) for f in K.frames("all") if f["set"] in sets and os.path.exists(H+f"/../data/x/{f['id']}.npz") and (not only or f["case"] in only)]
def first(fr,key,ok=None):
    """row of the best pair (smallest key) per point, -1 if none"""
    k=np.where(np.ones(len(fr.pt),bool) if ok is None else ok,key,np.inf); o=np.lexsort((k,fr.pt)); p=fr.pt[o]; f=np.r_[True,p[1:]!=p[:-1]]; r=np.full(fr.n,-1); good=np.isfinite(k[o[f]]); r[p[f][good]]=o[f][good]; return r
class Score:
    """values: dict name -> list (one array per frame, dBZ, -99 nothing, nan can't see). Compares with NOAA like the stick does."""
    def __init__(s,FR): s.FR=FR; s.T=K.Table([x.f for x in FR]); s.T.draws(); s.C={}; s.V={}; [s.add("noaa:"+k,[x.noaa[k] for x in FR]) for k in("base","hsr")]
    def add(s,n,vals):
        s.V[n]=vals; v=np.concatenate([a[:x.ns] for a,x in zip(vals,s.FR)]); s.C[n]=(v,K.curve(s.T,v)); return s
    def clear(s,n,c=5): a=[(np.nan_to_num(v[x.ns:],nan=-99)>=c) for v,x in zip(s.V[n],s.FR)]; return 100*np.concatenate(a).mean()
    def show(s,names=None,thr=5,groups=True,head=True):
        T=s.T; names=names or [n for n in s.C if not n.startswith("noaa")]
        if head: print(f"{len(s.FR)} moments, {len(T.cases)} storms, {int(T.wet.sum())} wet, {int((~T.wet).sum())} dry; clear places {sum(x.n-x.ns for x in s.FR)}\n{'':26s}RIGHT  rain  dry | equal false echo: vs hsr             vs base            | as shown vs hsr      | % of clear places with 5+ / 15+ / 20+")
        for n in ["noaa:base","noaa:hsr"]*head+names:
            v,c=s.C[n]; a=K.at5(c,thr); o=f"{n[:26]:26s}{(a[0][0]+a[1][0])/2:5.1f} {a[0][0]:5.1f} {a[1][0]:5.1f} | "
            if n[:4]!="noaa":
                for r in("noaa:hsr","noaa:base"): e,q=K.even(c,s.C[r][1],thr); d=e-q; o+="%5.1f/%5.1f %+5.1f (%+.1f %+.1f)%s "%(e[0],q[0],d[0],*K.ci(d),K.sure(d))
                b=K.at5(s.C["noaa:hsr"][1],thr); d=(a[0]+a[1]-b[0]-b[1])/2; o+="| %+4.1f (%+.1f %+.1f)%s "%(d[0],*K.ci(d),K.sure(d))
            print(o+"| %.2f / %.2f / %.2f"%tuple(s.clear(n,q) for q in(5,15,20)))
        if groups: s.groups(names,thr)
    def groups(s,names,thr=5):
        T=s.T; G=[g for b in("distance","terrain") for g in K.groups(T,b)]+[("near Canada (north of 47.5)",T.lat>47.5)]; H_=[("clear sky, dry",T.clear&~T.wet),("dry near rain",T.near)]
        print(f"{'':32s}{'wet':>5s} RIGHT "+" ".join(f"{n[-10:]:>10s}" for n in ["base","hsr"]+names)+"  | equal false echo vs hsr / vs base")
        for g,m in G:
            c={n:K.curve(T,s.C[n][0],m) for n in ["noaa:base","noaa:hsr"]+names}; k=int((m&T.wet).sum()); o=f"{g[:32]:32s}{k:5d}       "; h=sum(K.at5(c["noaa:hsr"],thr))/2
            for n in c: r=sum(K.at5(c[n],thr))/2; o+=f"{r[0]:10.1f}"+(K.sure(r-h) if n!="noaa:hsr" else " ")
            o+=" | "
            for n in names:
                for r in("noaa:hsr","noaa:base"): e,q=K.even(c[n],c[r],thr); o+="%+5.1f%s "%(e[0]-q[0],K.sure(e-q))
                o+="; "
            print(o)
