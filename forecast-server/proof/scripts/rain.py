"""Chance of rain for a local day (0.01 in or more), amounts, snow, sky and hourly values."""
import numpy as np,pandas as pd,ev,prep as P
L=lambda p:np.log(np.clip(p,.01,.99)/(1-np.clip(p,.01,.99)))
WE=[(.845,.479,.463),(.589,.596,-.098),(.385,.584,-.299),(.124,.75,-.526),(.134,.735,-.524),(.134,.735,-.524),(.143,.712,-.5)]
def pops(sets):
    rows=[]
    for n in ev.names(sets):
        z=dict(np.load(f"{P.S}/p/{n}.npz")); H,mid,now=z["H"],z["mid"],float(z["now"]); h=np.round(ev.chances(z)); ob=ev.day_obs(z,"rain"); hr=ev.hour_obs(z,"r")
        for k in range(P.ND):
            lo=mid[:,k] if k else np.full(P.N,now); hi=mid[:,k+1]; m=(H[None]>lo[:,None])&(H[None]<=hi[:,None]); full=(m&np.isnan(h)).sum(1)==0
            g=np.where(m,h,np.nan)/100; most=np.nanmax(g,1); same=np.zeros_like(m); same[:,1:]=(h[:,1:]==h[:,:-1])&m[:,:-1]; late=(H>now+30*3600)&((H/3600-1)%6!=0); again=same&late[None]
            dry=np.nanprod(np.where(m&~again,1-g,1),1)
            s6=[(e,i) for i,e in enumerate(z["Epop6"])]; q=np.zeros((P.N,0))
            f6=np.ones(P.N); wmax6=np.zeros(P.N); w12=np.zeros(P.N); n12=np.zeros(P.N)
            for e,i in s6:
                ov=np.clip((np.minimum(hi,e)-np.maximum(lo,e-21600))/21600,0,1); v=np.nan_to_num(z["Vpop6"][:,i])/100; f6*=(1-v*ov); wmax6=np.maximum(wmax6,v*ov)
            for i,e in enumerate(z["Epop12"]):
                ov=np.clip((np.minimum(hi,e)-np.maximum(lo,e-43200))/43200,0,1); v=np.nan_to_num(z["Vpop12"][:,i])/100; w12=np.maximum(w12,v*ov)
            fp=np.full(P.N,np.nan)
            if "Vfpop12" in z:
                for i,e in enumerate(z["Efpop12"]):
                    ov=np.clip((np.minimum(hi,e)-np.maximum(lo,e-43200))/43200,0,1); v=z["Vfpop12"][:,i]/100; fp=np.fmax(fp,np.where(ov>=.4,v,np.nan))
            o=ob[:,k] if k else np.where((m&np.isnan(hr)).sum(1)==0,np.nansum(np.where(m,hr,0),1),np.nan)
            a,b,c=WE[min(k,6)]; mix=np.maximum(1/(1+np.exp(-(a*L(most)+b*L(1-dry)+c))),most)
            rows.append(pd.DataFrame(dict(issue=n,s=np.arange(P.N),k=k,most=most,any=1-dry,any6=1-f6,max6=wmax6,p12=w12,nws=fp,mix=mix.round(2),wet=np.where(np.isnan(o),np.nan,o>=.25),full=full,am=now%86400>43200)))
    return pd.concat(rows,ignore_index=True)
def logit(X,y,it=40,l2=1e-3):
    b=np.zeros(X.shape[1])
    for _ in range(it):
        p=1/(1+np.exp(-X@b)); W=p*(1-p)+1e-9; n=b+np.linalg.solve((X*W[:,None]).T@X+l2*np.eye(len(b)),X.T@(y-p)-l2*b)
        if abs(n-b).max()<1e-7: break
        b=n
    return n
FE={"most+any (like us-mix)":lambda d:[d.k*0+1,L(d.most),L(d["any"])],"p12":lambda d:[d.k*0+1,L(d.p12)],"p12+any6":lambda d:[d.k*0+1,L(d.p12),L(d.any6)],"p12+max6+any6":lambda d:[d.k*0+1,L(d.p12),L(d.max6),L(d.any6)],"p12+any+most":lambda d:[d.k*0+1,L(d.p12),L(d["any"]),L(d.most)]}
GR=[(0,0),(1,1),(2,2),(3,3),(4,5),(6,7),(8,9)]
if __name__=="__main__":
    d=pops(["fit","fit_and_choose"]); c=pops(["proof_1_first_mix"]); d.to_pickle("fit-pop.pkl"); c.to_pickle("choice-pop.pkl")
    d=d[d.full&d.wet.notna()]; c=c[c.full&c.wet.notna()].copy(); T={}
    for n in("most","mix","nws"): T[n]=((c[n]-c.wet)**2).groupby(c.k).mean()
    for n,f in FE.items():
        p=pd.Series(np.nan,c.index)
        for a,b in GR:
            t=d[(d.k>=a)&(d.k<=b)]; e=c[(c.k>=a)&(c.k<=b)]; w=logit(np.column_stack(f(t)).astype(float),t.wet.values.astype(float)); p[e.index]=1/(1+np.exp(-np.column_stack(f(e)).astype(float)@w)); 
            if n in("p12+any6","p12+max6+any6"): print(n,(a,b),w.round(3))
        c["P "+n]=p; T[n]=((p-c.wet)**2).groupby(c.k).mean()
    print("Brier score, lower is better"); print(pd.DataFrame(T).T.round(4).to_string()); c.to_pickle("choice-pop.pkl")
