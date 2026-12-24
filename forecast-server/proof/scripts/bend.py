import sys,io,contextlib; sys.path.insert(0,"tools")
with contextlib.redirect_stdout(io.StringIO()): import var
from var import *; from fit import warm
cs=lambda d:np.cos((d.doy-15)*2*np.pi/365); I=sorted(d.issue.unique()); FO=[set(I[i::6]) for i in range(6)]
LO={"line":lambda d:[one(d),d.nL,d.nlo,H(d.hlo,d.nlo)]}|{f"bend {b}":(lambda b:lambda d:[one(d),d.nL,d.nlo,H(d.hlo,d.nlo),cold(d.nlo,b)])(b) for b in(10,15,20)}|{"bend 15, wind":lambda d:[one(d),d.nL,d.nlo,H(d.hlo,d.nlo),cold(d.nlo,15),d.nwx]}
base=lambda d:[one(d),d.nH,d.nhi,H(d.hhi,d.nhi),d.ghi,c3(d),cs(d)]
HI={"line":base}|{f"hot {b}":(lambda b:lambda d:base(d)+[warm(d.nH,b)])(b) for b in(85,90,95)}|{"hot season":lambda d:base(d)+[np.maximum(0,-cs(d))*(d.nH-80)]}
d["cold"]=0
for o,S,dl,cuts in(("olo",LO,100,{"all":lambda x:x.k>0,"obs<=0":lambda x:x.olo<=0,"Blend<=5":lambda x:x.nlo<=5}),("ohi",HI,.3,{"all":lambda x:x.k>0,"obs>=95":lambda x:x.ohi>=95,"Blend>=92":lambda x:x.nH>=92})):
    fit.lad=irls(dl); T={}
    for n,f in S.items():
        p=pd.concat([Q.run(d[~d.issue.isin(q)],d[d.issue.isin(q)],o,f)[0] for q in FO]).reindex(d.index)
        for cn,cf in cuts.items():
            for kn,kk in(("1-3",(1,3)),("4-7",(4,7))):
                m=d.full&d[o].notna()&cf(d)&d.k.between(*kk); T.setdefault(f"{cn} {kn} n={m.sum()}",{})[n]=f"{(p-d[o]).abs()[m].mean():.2f}/{(p-d[o])[m].mean():+.1f}"
    p=Q.usmix(d,o); 
    for cn,cf in cuts.items():
        for kn,kk in(("1-3",(1,3)),("4-7",(4,7))): m=d.full&d[o].notna()&cf(d)&d.k.between(*kk); T[f"{cn} {kn} n={m.sum()}"]["mix (fitted here)"]=f"{(p-d[o]).abs()[m].mean():.2f}/{(p-d[o])[m].mean():+.1f}"
    print(o,"miss/bias"); print(pd.DataFrame(T).to_string())
