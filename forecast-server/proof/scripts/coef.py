import choose as Q,numpy as np,pandas as pd,json; from fit import one,cold
d,c=Q.d,Q.c; H=Q.H
for x in(d,c): x["full"]=x[["nhi","nlo","nwx","ngx","bhi","blo","bwx","bgx","nH","nL"]].notna().all(axis=1)|(x.k==0)&x[["nhi","nlo","nwx","ngx"]].notna().all(axis=1); x["full"]&=(x.k>0)|x.am
c25=lambda d:np.where(d.k<=3,cold(d.nH,25),0)
F={"high":("ohi",lambda d:[one(d),d.nH,d.nhi,c25(d)],lambda d:[one(d),d.nH,d.nhi,d.hhi,c25(d)]),"low":("olo",lambda d:[one(d),d.nlo],lambda d:[one(d),d.nlo,d.hlo]),"wind":("owx",lambda d:[one(d),d.nwx,d.ngx],lambda d:[one(d),d.nwx,d.ngx,d.hmx,d.hgx]),"gust":("ogx",lambda d:[one(d),d.nwx,d.ngx],lambda d:[one(d),d.nwx,d.ngx,d.hmx,d.hgx])}
out={}
for n,(o,a,b) in F.items():
    f=lambda x:x
    p=Q.run(d,c,o,a)[1]; dh=d[d.k<=1].copy(); dh["full"]&=dh[["hhi","hlo","hmx","hgx"]].notna().all(axis=1); out[n]={"blend":[v.tolist() for v in p.values()],"hrrr":[]}
    for k in(0,1):
        t=dh[(dh.k==k)&dh.full&dh[o].notna()]; out[n]["hrrr"].append(__import__("fit").lad(np.column_stack(b(t)),t[o].values).round(3).tolist()); print(n,k,len(t))
for n in out: print(n,json.dumps(out[n]))
