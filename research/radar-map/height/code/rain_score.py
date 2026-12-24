"""Day totals against gauges nobody used. python3 rain_score.py practice|exam"""
import sys,json,os,datetime as dt,zlib,numpy as np
from scipy.spatial import cKDTree
G="../data/g/"; MM=25.4
def offset(lat,lon,st,day):
    b=np.where(lon>-85.6,-5,np.where(lon>-101,-6,np.where(lon>-114.05,-7,-8))); d=dt.date.fromisoformat(day); y=d.year
    s=dt.date(y,3,8)+dt.timedelta(days=(6-dt.date(y,3,8).weekday())%7); e=dt.date(y,11,1)+dt.timedelta(days=(6-dt.date(y,11,1).weekday())%7); return b+np.where((s<=d<e)&(st!="AZ"),1,0)
def held(i): return zlib.crc32(i.encode())%5==0        # one volunteer in five is only for checking
def xy(la,lo): return np.c_[la*111.2,lo*111.2*np.cos(np.radians(39))]
def load(day,h2=1.5):
    z=dict(np.load(G+f"daa_{day}.npz")); ID={i:k for k,i in enumerate(z["ID"])}; V=z["V"]; H=z["H"]
    W=np.where(H<1e8,np.exp(-(H/h2)**2)+1e-9,0)[None]; ok=np.isfinite(V); w=W*ok; R=np.where(w.sum(1)>0,(np.where(ok,V,0)*w).sum(1)/np.maximum(w.sum(1),1e-12),np.nan)   # 28 hours x places, inches
    r=[x for x in json.load(open(G+day+".json")) if x[2] in ID and x[4] is not None]; k=np.array([ID[x[2]] for x in r]); st=np.array([x[0] for x in r]); net=np.array([x[1] for x in r]); g=np.array([x[3] for x in r],float); hr=np.array([x[4] for x in r])
    la,lo=z["LA"][k],z["LO"][k]; end=hr-offset(la,lo,st,day); C=np.vstack([np.zeros((1,R.shape[1])),np.cumsum(np.nan_to_num(R),0)]); nan=np.vstack([np.zeros((1,R.shape[1])),np.cumsum(~np.isfinite(R),0)])
    # hour index j ends at day-1 12Z + j; the total ending at `end` UTC is hours j = end-11 ... end+12
    q=(end>=11)&(end<=15); k,st,net,g,la,lo,end=(a[q] for a in(k,st,net,g,la,lo,end)); a=end-11; ours=C[a+24,k]-C[a,k]; gaps=nan[a+24,k]-nan[a,k]
    N={p:np.array([z[f"{p}_{e}"][i] if f"{p}_{e}" in z else np.nan for e,i in zip(end,k)])/MM for p in("RadarOnly_QPE_24H","MultiSensor_QPE_24H_Pass1","MultiSensor_QPE_24H_Pass2")}
    P=xy(la,lo); t=cKDTree(P); d,j=t.query(P,k=7); med=np.median(g[j[:,1:]],1); bad=(np.abs(g-med)>1)&((g>5*med+.1)|(g<.2*med)); good=~bad&(gaps<=2)&np.all([np.isfinite(v)&(v>=0) for v in N.values()],0)
    T=np.array([held(i) for i in z["ID"][k]])&(net=="COCORAHS"); return dict(P=P[good],g=g[good],ours=ours[good],N={p:v[good] for p,v in N.items()},test=T[good],day=day,bad=int(bad.sum()),gap=int((gaps>2).sum()))
def correct(d,base,use,at,L=30,a=.1,near=12,mode="log"):
    """moves a map to the gauges around each place: the logs of gauge/map, weighted by distance; far from gauges the map stays"""
    t=cKDTree(d["P"][use]); r,j=t.query(d["P"][at],k=near); gb,rb=d["g"][use],base[use]; w=np.exp(-(r/L)**2)
    res=np.log((gb+a)/(rb+a)) if mode=="log" else gb-rb; e=(w*res[j]).sum(1)/(w.sum(1)+.25); return np.maximum((base[at]+a)*np.exp(np.clip(e,-2,2))-a,0) if mode=="log" else np.maximum(base[at]+e,0)
def krige(d,base,use,at,L=40,a=.1,near=16,nug=.3):
    """like correct(), but gauges that stand together share their say (simple kriging of the log of gauge/map)"""
    t=cKDTree(d["P"][use]); r,j=t.query(d["P"][at],k=near); q=d["P"][use][j]; res=np.log((d["g"][use]+a)/(base[use]+a)); D=np.sqrt(((q[:,:,None]-q[:,None])**2).sum(-1)); K=np.exp(-D/L)+nug*np.eye(near); k=np.exp(-r/L); w=np.linalg.solve(K,k[:,:,None])[:,:,0]
    return np.maximum((base[at]+a)*np.exp(np.clip((w*res[j]).sum(1),-2,2))-a,0)
def gauges_only(d,use,at,L=30,near=12): t=cKDTree(d["P"][use]); r,j=t.query(d["P"][at],k=near); w=1/(r**2+4); return (w*d["g"][use][j]).sum(1)/w.sum(1)
def stats(g,v): e=v-g; return np.abs(e).mean(),np.sqrt((e**2).mean()),v.sum()/g.sum(),np.corrcoef(g,v)[0,1]
def run(which,opt={},show=True):
    D=[load(d,opt.get("h2",1.5)) for d,s in json.load(open(G+"days.json")) if s==which and os.path.exists(G+f"daa_{d}.npz") and os.path.exists(G+f"{d}.json")]; out=[]
    kw={k:v for k,v in opt.items() if k!="h2"}
    for d in D:
        at=np.flatnonzero(d["test"]); use=np.flatnonzero(~d["test"]); g=d["g"][at]; m={"ours radar only":d["ours"][at],"NOAA radar only":d["N"]["RadarOnly_QPE_24H"][at],"NOAA + gauges, 1st":d["N"]["MultiSensor_QPE_24H_Pass1"][at],"NOAA + gauges, 2nd":d["N"]["MultiSensor_QPE_24H_Pass2"][at],"gauges only":gauges_only(d,use,at),"ours + gauges":correct(d,d["ours"],use,at,**kw),"NOAA radar + our gauges":correct(d,d["N"]["RadarOnly_QPE_24H"],use,at,**kw),"NOAA 2nd + our gauges":correct(d,d["N"]["MultiSensor_QPE_24H_Pass2"],use,at,**kw)}
        k=np.any([v>=.05 for v in m.values()],0)|(g>=.05); out.append((d["day"],g[k],{n:v[k] for n,v in m.items()}))
        if show: print(d["day"],"places",len(d["g"]),"checked",int(k.sum()),"thrown out",d["bad"],"gaps",d["gap"]," ".join(f"{n}: {stats(g[k],v[k])[0]:.3f}" for n,v in m.items()))
    return out
def table(out):
    rng=np.random.default_rng(1); names=list(out[0][2]); n=len(out); ref="NOAA + gauges, 2nd"; print(f"days {n}, checks {sum(len(o[1]) for o in out)}")
    dr=[np.arange(n)]+[rng.integers(0,n,n) for _ in range(1000)]; ab=np.array([[np.abs(v-g).sum() for v in m.values()] for _,g,m in out]); c=np.array([len(g) for _,g,_ in out])
    for i,nm in enumerate(names):
        g=np.concatenate([o[1] for o in out]); v=np.concatenate([o[2][nm] for o in out]); s=stats(g,v); q=np.array([ab[d,i].sum()/c[d].sum()-ab[d,names.index(ref)].sum()/c[d].sum() for d in dr]); lo,hi=np.percentile(q[1:],[2.5,97.5]); big=g>=1
        print(f"{nm:26s} error {s[0]*MM:5.2f} mm  rms {s[1]*MM:5.2f}  total {s[2]*100:4.0f}%  corr {s[3]:.3f} | vs NOAA 2nd {q[0]*MM:+.2f} ({lo*MM:+.2f} to {hi*MM:+.2f}) better on {int((ab[:,i]<ab[:,names.index(ref)]).sum())} of {n} days | 1 inch and more ({big.sum()}): error {np.abs(v-g)[big].mean()*MM:.1f} total {v[big].sum()/g[big].sum()*100:.0f}%")
if __name__=="__main__": table(run(sys.argv[1],json.loads(sys.argv[2]) if len(sys.argv)>2 else {}))
