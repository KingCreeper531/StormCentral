import json,csv,sys,numpy as np,datetime as D,pandas as pd
o=np.load("ghcn/obs.npz"); st=list(csv.DictReader(open("ghcn/pick.csv"))); J=json.load(open(sys.argv[1])); R=[]
for n,L in J.items():
    for s,x in enumerate(L):
        k0=(D.date.fromisoformat(x["day"])-D.date(2025,12,1)).days
        for q in range(3):
            k=k0+q
            if k>=390: continue
            for e,(nm,ob) in enumerate((("high",o["hi"]),("low",o["lo"]))):
                r=dict(issue=n,s=s,net=st[s]["id"][2],var=nm,dz=x["z"]-x["el"],obs=ob[s,k]); 
                for c in "abcm": r[c]=x[c][e][q]
                R.append(r)
d=pd.DataFrame(R).dropna(); d=d[(d.obs>-50)&(d.obs<55)]; d=d[(d.a-d.obs).abs()<25]
print(len(d),"cases",d.s.nunique(),"stations",d.issue.nunique(),"days; miss °F days 1-3; a = as the server does it (terrain tile), b = the grid's ground, c = the station's own height, m = the app's mix")
rng=np.random.default_rng(3); I=sorted(d.issue.unique()); ix={v:i for i,v in enumerate(I)}; W=np.stack([np.bincount(rng.integers(0,len(I),len(I)),minlength=len(I)) for _ in range(2000)])
for v in("high","low"):
    for nm,m in(("all",d.s>=0),("grid within 50 m",d.dz.abs()<50),("50-200 m off",d.dz.abs().between(50,200)),("200 m+ off",d.dz.abs()>200),("station in a valley, 100 m+ below the grid",d.dz>100),("on a ridge, 100 m+ above",d.dz<-100),("SNOTEL",d.net=="S"),("RAWS",d.net=="R")):
        x=d[(d["var"]==v)&m]; 
        if len(x)<100: continue
        E={c:(x[c]-x.obs).abs()*1.8 for c in"abcm"}; g=(E["m"]-E["a"]).groupby(x.issue.map(ix)).agg(["sum","count"]).reindex(range(len(I)),fill_value=0); z=(W@g["sum"].values)/np.maximum(W@g["count"].values,1)
        print(f"{v:5s}{nm:44s}{len(x):6d} {x.s.nunique():4d} st  "+"  ".join(f"{c} {E[c].mean():.2f} ({((x[c]-x.obs)*1.8).mean():+.1f})" for c in"abcm")+f"   ours nearer than the mix by {np.percentile(z,5):+.2f} to {np.percentile(z,95):+.2f}")
