import pandas as pd,numpy as np,ev
I=ev.names(["proof_1_first_mix"]); ix={n:i for i,n in enumerate(I)}; n=len(I); W=np.stack([np.bincount(np.random.default_rng(s).integers(0,n,n),minlength=n) for s in range(2000)])
def r(x,g):
    a=pd.DataFrame(dict(i=x.issue.map(ix).values,d=g.values)).groupby("i").d.agg(["sum","count"]).reindex(range(n),fill_value=0); v=(W@a["sum"].values)/np.maximum(W@a["count"].values,1); return f'{a["sum"].sum()/a["count"].sum():+.2f} ({np.percentile(v,5):+.2f}..{np.percentile(v,95):+.2f})'
print("gain over the Weather Service, choice days"); 
for own,age in(("choA","2.5"),("choB","8.5"),("cho12","14.5"),("cho24","26.5")):
    d=pd.read_pickle(f"scored-proof_1_first_mix-{own}.pkl"); am=(d.k>0)|d.am; print(f"run {age} h old")
    for nm,o,a,c in(("high","ohi","own_hi","fH"),("low","olo","own_lo","fL"),("gust","ogx","own_gx","fgx"),("rain chance","pop_wet","own_p","pop_nws")):
        out=[]
        for k0,k1 in((0,0),(1,1),(2,3),(4,5),(6,7)):
            x=d[am&d.k.between(k0,k1)&d[[o,a,c]].notna().all(axis=1)]; 
            if len(x)<100 or(nm=="low" and k0==0): out.append("-"); continue
            f=(lambda p:(p-x[o])**2) if nm=="rain chance" else (lambda p:abs(p-x[o])); g=f(x[c])-f(x[a]); out.append(r(x,g) if nm!="rain chance" else r(x,g*100)+"/100")
        print("  ",nm,"today, 1, 2-3, 4-5, 6-7:"," | ".join(out))
