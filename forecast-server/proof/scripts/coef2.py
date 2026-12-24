import io,contextlib,json,numpy as np
with contextlib.redirect_stdout(io.StringIO()): import var
from var import *
cs=lambda d:np.cos((d.doy-15)*2*np.pi/365)
def out(nm,o,f,dl,need,ks):
    fit.lad=irls(dl); r=[]
    for a,b in ks:
        t=d[(d.k>=a)&(d.k<=b)&d.full&d[o].notna()&d[need].notna().all(axis=1)]; r.append(fit.lad(np.column_stack(f(t)),t[o].values).round(3).tolist())
    print(nm,json.dumps(r))
G=Q.GR
out("HIGH",'ohi',lambda d:[one(d),d.nH,d.nhi,d.ghi,c3(d),cs(d)],.3,["ghi"],G)
out("HIGH_HRRR",'ohi',lambda d:[one(d),d.nH,d.nhi,d.ghi,c3(d),cs(d),d.hhi],.3,["ghi","hhi"],[(0,0),(1,1)])
out("HIGH_ALONE",'ohi',lambda d:[one(d),d.nH,d.nhi,c3(d),cs(d)],.3,[],G)
out("LOW",'olo',lambda d:[one(d),d.nL,d.nlo],100,[],G)
out("LOW_HRRR",'olo',lambda d:[one(d),d.nL,d.nlo,d.hlo],100,["hlo"],[(0,0)])
