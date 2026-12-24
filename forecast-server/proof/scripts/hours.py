import numpy as np,ev,prep as P,fit
B=[(0,3),(3,6),(6,12),(12,24),(24,36),(36,60),(60,108),(108,180),(180,240)]
def get(sets,keys):
    out=[]
    for n in ev.names(sets):
        z=dict(np.load(f"{P.S}/p/{n}.npz")); L=((z["H"]-float(z["now"]))/3600); out.append((L,{k:z[k] for k in keys if k in z},{"t":ev.hour_obs(z,"t"),"w":ev.hour_obs(z,"w"),"c":ev.hour_obs(z,"c"),"g":ev.hour_obs(z,"g")}))
    return out
fi=get(["fit","fit_and_choose"],["nt","nw","ng","nc","ht","hw","hg","hc","bt","bw","bc"]); ch=get(["proof_1_first_mix"],["nt","nw","ng","nc","ht","hw","hg","hc","bt","bw","bc","ft","fw","fc"])
def col(d,f,a,b):
    X=[];Y=[]
    for L,z,o in d:
        m=(L>=a)&(L<b); X.append(np.stack([np.broadcast_to(np.asarray(v),z["nt"].shape)[:,m].ravel() for v in f(z)],1)); Y.append(m)
    return np.concatenate(X)
def obs(d,k,a,b): return np.concatenate([o[k][:,(L>=a)&(L<b)].ravel() for L,z,o in d])
one=lambda z:np.ones(z["nt"].shape); nn=lambda a,b:np.where(np.isnan(a),b,a)
import sys
for k,u,F in(("t",1.8,{"Blend":lambda z:[z["nt"]],"fit Blend":lambda z:[one(z),z["nt"]],"fit Blend+HRRR":lambda z:[one(z),z["nt"],nn(z["ht"],z["nt"])],"best match":lambda z:[z["bt"]],"NWS":lambda z:[z["ft"]]}),
             ("w",ev.MPH,{"Blend":lambda z:[z["nw"]],"fit Blend":lambda z:[one(z),z["nw"]],"fit Blend+HRRR":lambda z:[one(z),z["nw"],nn(z["hw"],z["nw"])],"best match":lambda z:[z["bw"]],"NWS":lambda z:[z["fw"]]}),
             ("c",1,{"Blend":lambda z:[z["nc"]],"best match":lambda z:[z["bc"]],"NWS":lambda z:[z["fc"]]})):
    print(k,"lead hours",B); 
    for n,f in F.items():
        r=[];q=[];cs=[]
        for a,b in B:
            y=obs(ch,k,a,b); X=col(ch,f,a,b); ok=np.isfinite(y)&np.isfinite(X).all(1)
            if ok.sum()<5000: r.append(np.nan); q.append(np.nan); continue
            p=X[:,0]
            if n.startswith("fit"):
                yt=obs(fi,k,a,b); Xt=col(fi,f,a,b); o2=np.isfinite(yt)&np.isfinite(Xt).all(1); ii=np.random.default_rng(0).permutation(np.where(o2)[0])[:150000]; co=fit.lad(Xt[ii],yt[ii]); p=X@co; cs.append(co.round(2).tolist())
            r.append(abs(p-y)[ok].mean()*u); q.append((p-y)[ok].mean()*u)
        print(f"  {n:16s} miss",np.round(r,2)," bias",np.round(q,2)); 
        if cs and "HRRR" in n: print("     weights",cs)
