"""The last hour's rain corrected with the airport stations' own reports of that hour (each station is left out when it is the one being checked), against NOAA's hour with gauges.
python3 rain_hour.py get | tune | score practice|exam '<json: L nug a near f mix>'"""
import sys,json,os; sys.path.insert(0,"."); from s3 import *; import mrms,numpy as np
from scipy.spatial import cKDTree
from rain_live import blend,F; MM=25.4; P="../data/g/hour_ms.npz"
ALL=[x for x in json.load(open(F)) if x]
if sys.argv[1]=="get":
    from concurrent.futures import ThreadPoolExecutor
    O=dict(np.load(P)) if os.path.exists(P) else {}
    def one(x):
        T=dt.datetime.fromisoformat(x["t"]); r={}
        LA=np.array([q[1] for q in x["rows"]]); LO=np.array([q[2] for q in x["rows"]])
        for p,at in(("MultiSensor_QPE_01H_Pass1_00.00",T+dt.timedelta(minutes=6)),("MultiSensor_QPE_01H_Pass2_00.00",T+dt.timedelta(minutes=6)),("RadarOnly_QPE_01H_00.00",T+dt.timedelta(minutes=6))):
            n=x["t"]+"|"+p[:-6]
            if n in O: continue
            f=mrms.newest(p,at,slack=3)
            if not f: continue
            v,la,lo,st=mrms.read(get(MR+"/"+f[0])); r[n]=v[np.clip(np.round((la-LA)/st).astype(int),0,v.shape[0]-1),np.clip(np.round((LO-lo)/st).astype(int),0,v.shape[1]-1)]/MM
        return x["t"],r
    with ThreadPoolExecutor(3) as ex:
        for t,r in ex.map(one,ALL): O.update(r); print(t,len(r),flush=True)
    np.savez_compressed(P,**O); sys.exit()
O=dict(np.load(P)); wet={r[0] for x in ALL for r in x["rows"] if r[3]>=.01}
def day(x):
    k=[i for i,r in enumerate(x["rows"]) if r[0] in wet and blend(r) is not None and r[6]>=0]; R=[x["rows"][i] for i in k]; d=dict(P=np.array([[r[1]*111.2,r[2]*111.2*np.cos(np.radians(r[1]))] for r in R]),g=np.array([r[3] for r in R]),o=np.array([blend(r) for r in R]),n=np.array([r[6] for r in R]),t=x["t"])
    for q,s in(("p1","MultiSensor_QPE_01H_Pass1"),("p2","MultiSensor_QPE_01H_Pass2"),("r0","RadarOnly_QPE_01H")): d[q]=O[x["t"]+"|"+s][k] if x["t"]+"|"+s in O else np.full(len(k),np.nan)
    bad=(d["g"]>=1)&(np.maximum(d["o"],d["n"])<.1); d["use"]=~bad; return d
def loo(d,b,L=60,nug=.6,a=.1,near=12,f=1.,**_):
    b=b*f; t=cKDTree(d["P"][d["use"]]); id_=np.flatnonzero(d["use"]); r,j=t.query(d["P"],k=near+1); G=np.log((d["g"][id_]+a)/(b[id_]+a)); out=np.empty(len(b))
    self_=id_[j]==np.arange(len(b))[:,None]; r=np.where(self_,1e6,r); o=np.argsort(r,1)[:,:near]; r=np.take_along_axis(r,o,1); j=np.take_along_axis(j,o,1); q=d["P"][id_][j]; D=np.sqrt(((q[:,:,None]-q[:,None])**2).sum(-1)); K=np.exp(-D/L)+nug*np.eye(near); w=np.linalg.solve(K,np.exp(-r/L)[:,:,None])[:,:,0]; return np.maximum((b+a)*np.exp(np.clip((w*G[j]).sum(1),-2,2))-a,0)
def maps(d,kw):
    h=(d["o"]+d["n"])/2; m={"NOAA radar only":d["n"],"NOAA radar only, 6 min on":d["r0"],"NOAA with gauges, 1st":d["p1"],"NOAA with gauges, 2nd":d["p2"],"ours, radar only":d["o"],"ours + airports":loo(d,d["o"],**kw),"half and half + airports":loo(d,h,**kw)}
    return m
def score(which,kw,show=True):
    rng=np.random.default_rng(2); D=[day(x) for x in ALL if x["set"]==which]; D=[d for d in D if np.isfinite(d["p1"]).all() and np.isfinite(d["p2"]).all()]; M=[maps(d,kw) for d in D]; names=list(M[0]); ab=[];n=[];E={k:[] for k in names}
    for d,m in zip(D,M): k=d["use"]&(np.max([d["g"]]+list(m.values()),0)>=.01); ab.append([np.abs(m[q]-d["g"])[k].sum() for q in names]); n.append(k.sum()); [E[q].append(np.c_[m[q][k],d["g"][k]]) for q in names]
    ab=np.array(ab); n=np.array(n); dr=[np.arange(len(D))]+[rng.integers(0,len(D),len(D)) for _ in range(1000)]; q=np.array([ab[x].sum(0)/n[x].sum() for x in dr])*MM; ref=min((2,3),key=lambda i:q[0,i])
    print(which,len(D),"hours",n.sum(),"station hours; against",names[ref])
    for i,k in enumerate(names): e=np.concatenate(E[k]); z=q[:,i]-q[:,ref]; print(f"{k:28s} error {q[0,i]:.3f} mm, total {100*e[:,0].sum()/e[:,1].sum():.0f}%, corr {np.corrcoef(e.T)[0,1]:.3f} | {z[0]:+.3f} ({np.percentile(z[1:],2.5):+.3f} to {np.percentile(z[1:],97.5):+.3f}), better in {int((ab[:,i]<ab[:,ref]).sum())} of {len(D)}")
if sys.argv[1]=="tune":
    D=[day(x) for x in ALL if x["set"]=="practice"]
    for b in("o","h"):
        for kw in [dict(L=L,nug=u,a=a,f=f) for L in(40,80,150) for u in(.6,1.5) for a in(.05,.15) for f in(.8,1.)]:
            e=[];n=0
            for d in D: v=loo(d,d["o"] if b=="o" else (d["o"]+d["n"])/2,**kw); k=d["use"]&(np.maximum(np.maximum(d["g"],d["o"]),d["n"])>=.01); e.append(np.abs(v-d["g"])[k].sum()); n+=k.sum()
            print(b,kw,round(sum(e)/n*MM,4))
elif sys.argv[1]=="score": score(sys.argv[2],json.loads(sys.argv[3]))
