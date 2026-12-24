import choose as Q,numpy as np,pandas as pd; from fit import one,cold; import fit
d,c=Q.d,Q.c; H=Q.H
for x in(d,c): x["full"]=x[["nhi","nlo","nwx","ngx","bhi","blo","bwx","bgx","nH","nL","ghi","glo"]].notna().all(axis=1)&((x.k>0)|x.am)
def irls(delta):
    def f(X,y):
        w=np.ones(len(y))
        for _ in range(40):
            b=np.linalg.solve(X.T@(X*w[:,None])+1e-6*np.eye(X.shape[1]),X.T@(w*y)); w=1/np.maximum(abs(y-X@b),delta)
        return b
    return f
c3=lambda d:np.where(d.k<=3,cold(d.nH,25),0)
HI={"now":lambda d:[one(d),d.nH,d.nhi,H(d.hhi,d.nhi),c3(d)],"+gfs":lambda d:[one(d),d.nH,d.nhi,H(d.hhi,d.nhi),d.ghi,c3(d)],"+gfs no cold":lambda d:[one(d),d.nH,d.nhi,H(d.hhi,d.nhi),d.ghi],"+gfs +season":lambda d:[one(d),d.nH,d.nhi,H(d.hhi,d.nhi),d.ghi,c3(d),np.cos((d.doy-15)*2*np.pi/365)]}
LO={"now":lambda d:[one(d),d.nlo,H(d.hlo,d.nlo)],"+nL":lambda d:[one(d),d.nlo,d.nL,H(d.hlo,d.nlo)],"+gfs":lambda d:[one(d),d.nlo,H(d.hlo,d.nlo),d.glo],"+cloud,wind":lambda d:[one(d),d.nlo,H(d.hlo,d.nlo),d.nwx]}
for o,S in(("ohi",HI),("olo",LO)):
    T={}
    for dl in(.3,3,100):
        fit.lad=irls(dl)
        for n,f in S.items():
            p=Q.run(d,c,o,f)[0]; m=c.full&c[o].notna(); T[f"{n} loss {dl}"]=(p-c[o]).abs()[m].groupby(c.k).mean()
            if n=="now": T[f"   bias {dl}"]=(p-c[o])[m].groupby(c.k).mean()
    p=Q.usmix(c,o); T["mix"]=(p-c[o]).abs()[m].groupby(c.k).mean(); print(o); print(pd.DataFrame(T).T.round(3).to_string())
