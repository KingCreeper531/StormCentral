"""verdict.py <set> <own folder>…: win, tie or loss against the app's mix, by the rules in README.md, for each age."""
import sys,numpy as np,pandas as pd,ev
SET=sys.argv[1]; I=ev.names([SET]); ix={n:i for i,n in enumerate(I)}; n=len(I); rng=np.random.default_rng(11); W=np.stack([np.bincount(rng.integers(0,n,n),minlength=n) for _ in range(4000)])
def rng90(iss,g):
    a=pd.DataFrame(dict(i=pd.Series(iss).map(ix).values,d=np.asarray(g))).dropna().groupby("i").d.agg(["sum","count"]).reindex(range(n),fill_value=0); v=(W@a["sum"].values)/np.maximum(W@a["count"].values,1); return a["sum"].sum()/max(1,a["count"].sum()),*np.percentile(v,[5,95])
def word(m,lo,hi,t): return "WIN" if lo>0 and m>=t else "LOSS" if hi<0 and m<=-t else "tie"
for own in sys.argv[2:]:
    d=pd.read_pickle(f"scored-{SET}-{own}.pkl"); h=pd.read_pickle(f"hours-{SET}-{own}.pkl"); print(f"\n{own}: gain over the mix (90 % range), miss ours / mix / NWS"); am=(d.k>0)|d.am
    def row(name,m,o,a,b,c,t,e=lambda p,o:abs(p-o)):
        x=d[m&d[[o,a,b]].notna().all(axis=1)]; A,B=e(x[a],x[o]),e(x[b],x[o]); g=rng90(x.issue,B-A); C=e(x[c],x[o]).mean() if c else np.nan; print(f"{word(*g,t):4s} {name:44s} {g[0]:+.3f} ({g[1]:+.3f} to {g[2]:+.3f})  {A.mean():.3f} / {B.mean():.3f} / {C:.3f}  {len(x)} cases, {x.issue.nunique()} days")
    for nm,lo,hi in(("today",0,0),("tomorrow",1,1),("day 2",2,2),("day 3",3,3),("days 4-5",4,5),("days 6-7",6,7)):
        k=d.k.between(lo,hi)&am; row(f"high, {nm}",k,"ohi","own_hi","mix_hi","fH",.05)
        if lo: row(f"low, {nm}",k,"olo","own_lo","mix_lo","fL",.05)
        row(f"strongest gust, {nm}",k,"ogx","own_gx","mix_gx","fgx",.1)
        if lo<=3: row(f"chance of rain, {nm}",k,"pop_wet","own_p","mix_p","pop_nws",.002,lambda p,o:(p-o)**2)
    k=d.k.between(1,3); row("wind of the day, official, days 1-3",k,"owx","own_wx","mix_wx","fwx",.1); row("wind of the day, hourly reports, days 1-3",k,"owh","own_wx","mix_wx","fwx",.1)
    f=(d.own_hi+d.mix_hi)/2; l=(d.own_lo+d.mix_lo)/2
    for nm,lo,hi in(("days 1-3",1,3),("days 4-7",4,7)):
        k=d.k.between(lo,hi); row(f"high where 92 or more is forecast, {nm}",k&(f>=92),"ohi","own_hi","mix_hi","fH",.1); row(f"high where 25 or less is forecast, {nm}",k&(f<=25),"ohi","own_hi","mix_hi","fH",.1); row(f"low where 10 or less is forecast, {nm}",k&(l<=10),"olo","own_lo","mix_lo","fL",.1)
    B=[(0,6),(6,24),(24,48),(48,96),(96,168)]
    for v in("temp","wind"):
        for j,(x,y) in enumerate(B):
            q=h[(h["var"]==v)&(h.lead==j)].set_index("issue").reindex(I).fillna(0); r=lambda c:(W@q[c].values)/np.maximum(W@q[c+"_n"].values,1); g=r("mix")-r("own"); M={c:q[c].sum()/max(1,q[c+"_n"].sum()) for c in("own","mix","nws")}; m=M["mix"]-M["own"]; print(f"{word(m,*np.percentile(g,[5,95]),.05 if v=='temp' else .1):4s} {v} by the hour, {x}-{y} h{'':24s} {m:+.3f} ({np.percentile(g,5):+.3f} to {np.percentile(g,95):+.3f})  {M['own']:.3f} / {M['mix']:.3f} / {M['nws']:.3f}")
