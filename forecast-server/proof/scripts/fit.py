import numpy as np,pandas as pd,ev
GR=[(1,1),(2,2),(3,3),(4,5),(6,7),(8,9)]
def lad(X,y,it=60):
    w=np.ones(len(y)); b=None
    for _ in range(it):
        W=X*w[:,None]; n=np.linalg.solve(X.T@W+1e-6*np.eye(X.shape[1]),W.T@y)
        if b is not None and abs(n-b).max()<1e-5: break
        b=n; w=1/np.maximum(abs(y-X@b),.3)
    return b
one=lambda d:np.ones(len(d))
cold=lambda t,at:np.maximum(0,at-t)
warm=lambda t,at:np.maximum(0,t-at)
SETS={"ohi":{ "raw hourly max":None,"nH":None,
  "a+nH":lambda d:[one(d)], "a+b.nH":lambda d:[one(d),d.nH], "nH,cold,hot":lambda d:[one(d),d.nH,cold(d.nH,25),warm(d.nH,85)], "nH+nhi":lambda d:[one(d),d.nH,d.nhi], "nH+nhi+cold":lambda d:[one(d),d.nH,d.nhi,cold(d.nH,25)], "nH+nhi+best":lambda d:[one(d),d.nH,d.nhi,d.bhi], "nH+nhi+best+cold":lambda d:[one(d),d.nH,d.nhi,d.bhi,cold(d.nH,25)], "nH+nhi+h+g":lambda d:[one(d),d.nH,d.nhi,d.hhi.fillna(d.bhi),d.ghi]},
 "olo":{"raw hourly min":None,"nL":None,"a+nL":lambda d:[one(d)],"a+b.nlo":lambda d:[one(d),d.nlo],"nL+nlo":lambda d:[one(d),d.nL,d.nlo],"nL+nlo+cold":lambda d:[one(d),d.nL,d.nlo,cold(d.nlo,15)],"nL+nlo+best":lambda d:[one(d),d.nL,d.nlo,d.blo],"nL+nlo+best+cold":lambda d:[one(d),d.nL,d.nlo,d.blo,cold(d.nlo,15)]},
 "owx":{"raw":None,"a+b.w":lambda d:[one(d),d.nwx],"a+b.w+g":lambda d:[one(d),d.nwx,d.ngx],"w+best":lambda d:[one(d),d.nwx,d.bwx],"w+g+best":lambda d:[one(d),d.nwx,d.ngx,d.bwx,d.bgx]},
 "ogx":{"raw":None,"a+b.g":lambda d:[one(d),d.ngx],"a+b.g+w":lambda d:[one(d),d.ngx,d.nwx],"g+best":lambda d:[one(d),d.ngx,d.bgx],"g+w+best":lambda d:[one(d),d.ngx,d.nwx,d.bgx,d.bwx]}}
RAW={"ohi":("nhi","nH"),"olo":("nlo","nL"),"owx":("nwx","nwx"),"ogx":("ngx","ngx")}
def run(tr,te,o,name):
    f=SETS[o][name]; p=pd.Series(np.nan,te.index); co={}
    if f is None: return te[RAW[o][0] if name.startswith("raw") else RAW[o][1]],co
    offs=name.startswith("a+n") 
    for a,b in GR:
        t=tr[(tr.k>=a)&(tr.k<=b)&tr[o].notna()&tr.full]; e=te[(te.k>=a)&(te.k<=b)]
        X=np.column_stack(f(t)); base=t[RAW[o][1]].values if offs else 0; c=lad(X,t[o].values-base); co[(a,b)]=c.round(3); p[e.index]=np.column_stack(f(e))@c+(e[RAW[o][1]].values if offs else 0)
    return p,co
def ready(d):
    d["full"]=d[["nhi","nH","bhi","nlo","nL","blo","nwx","ngx","bwx","bgx","ghi","glo"]].notna().all(axis=1); return d
if __name__=="__main__":
    import sys
    d=ready(ev.days(["fit","fit_and_choose"])); c=ready(ev.days(["proof_1_first_mix"])); print("fit issues",d.issue.nunique(),"choice issues",c.issue.nunique())
    d.to_pickle("fit-days.pkl"); c.to_pickle("choice-days.pkl")
