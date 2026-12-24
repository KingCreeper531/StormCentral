"""score.py <set>: the server's own code against the others. Written and settled on the choice days; run once on the proof days."""
import os,sys,json,gzip,numpy as np,pandas as pd,ev,prep as P,rain,warnings; warnings.filterwarnings("ignore")
SET=sys.argv[1]; OWN=os.environ.get("OWN","own"); F=ev.F; MPH=ev.MPH; N=P.N; I=ev.names([SET])
def js(d,n):
    r=json.loads(gzip.open(f"{d}/{n}.json.gz").read()); return r
def grid(r,key,z,days):  # by local day from today on
    o=np.full((N,P.ND),np.nan)
    for s,x in enumerate(r):
        m={round(t):v for t,v in zip(x["d"],x[key])}
        for k in range(P.ND):
            v=m.get(round(z["mid"][s,k])); o[s,k]=np.nan if v is None else v
    return o
def hourly(r,key,H):
    o=np.full((N,len(H)),np.nan)
    for s,x in enumerate(r):
        a=np.array([np.nan if v is None else v for v in x[key]],float); i=((H-x["h"])/3600).round().astype(int); ok=(i>=0)&(i<len(a)); o[s,ok]=a[i[ok]]
    return o
D=[];HR=[]
BL=[(0,6),(6,24),(24,48),(48,96),(96,168),(168,235)]
base=ev.days([SET]); pop=rain.pops([SET])
for n in I:
    z=dict(np.load(f"p/{n}.npz")); a,b=js(OWN,n),js("mix",n); H=z["H"]; mid=z["mid"]; q=base[base.issue==n].copy(); w=pop[pop.issue==n].sort_values(["s","k"])
    for nm,r in(("own",a),("mix",b)):
        for c,k,u in(("hi","hi",F),("lo","lo",F),("wx","wx",lambda v:v*MPH),("gx","gx",lambda v:v*MPH),("p","p",lambda v:v/100)): q[f"{nm}_{c}"]=u(grid(r,k,z,0)).ravel()
    q["own_rain"]=grid(a,"r",z,0).ravel()
    # today counts from now on, as the truth does
    ot=F(hourly(a,"t",H)); q.loc[q.k==0,"own_hi"]=np.where(True,q.loc[q.k==0,"own_hi"],0)
    e=w.set_index(["s","k"]).reindex(pd.MultiIndex.from_arrays([q.s,q.k])); 
    for c in("most","nws","wet"): q["pop_"+c]=e[c].values
    # the largest hourly report of the day, the other way to look at wind
    q["owh"]=(P.byday(ev.hour_obs(z,"w"),H,mid,np.nanmax,need=.9)*MPH).ravel()
    sn=hourly(a,"sn",H+0); S=np.full((N,P.ND),np.nan); fs=S.copy(); hs=S.copy()
    for k in range(1,P.ND):
        m=(H[None]>mid[:,k:k+1])&(H[None]<=mid[:,k+1:k+2]); S[:,k]=np.where((m&np.isnan(sn)).any(1),np.nan,np.nansum(np.where(m,sn,0),1))
    if "Vfsnow" in z and len(z["Efsnow"]):
        for k in range(1,P.ND):
            t=np.zeros(N); cov=np.zeros(N)
            for i,e2 in enumerate(z["Efsnow"]):
                ov=np.clip((np.minimum(mid[:,k+1],e2)-np.maximum(mid[:,k],e2-21600))/21600,0,1); t+=np.nan_to_num(z["Vfsnow"][:,i])*100*ov; cov+=ov
            fs[:,k]=np.where(cov>=3.9,t,np.nan)
    q["own_snow"]=S.ravel()/2.54; q["nws_snow"]=fs.ravel()/2.54; q["osnow"]=q.osnow/2.54; D.append(q)
    L=(H-float(z["now"]))/3600; ob={k:ev.hour_obs(z,k) for k in"twc"}; mt=hourly(b,"t",H); mw=hourly(b,"w",H); ow=hourly(a,"w",H); oc=hourly(a,"c",H); nan=np.full_like(mt,np.nan)
    for j,(x,y) in enumerate(BL):
        m=(L>=x)&(L<y); 
        for v,u,cols in(("temp",1.8,dict(own=(ot-32)/1.8,mix=mt,best=z["bt"],blend=z["nt"],nws=z.get("ft",nan))),("wind",MPH,dict(own=ow,mix=mw,best=z["bw"],blend=z["nw"],nws=z.get("fw",nan))),("sky",1,dict(own=oc,mix=nan,best=z["bc"],blend=z["nc"],nws=z.get("fc",nan)))):
            o=ob[{"temp":"t","wind":"w","sky":"c"}[v]][:,m]; r=dict(issue=n,var=v,lead=j)
            ok=np.isfinite(o)&np.isfinite(cols["own"][:,m])&np.isfinite(cols["best"][:,m]); 
            if v!="sky": ok&=np.isfinite(mt[:,m])
            for c,p in cols.items(): d=abs(p[:,m]-o)*u; g=ok&np.isfinite(d); r[c]=d[g].sum(); r[c+"_n"]=g.sum()
            HR.append(r)
d=pd.concat(D,ignore_index=True); h=pd.DataFrame(HR); d.to_pickle(f"scored-{SET}-{OWN}.pkl"); h.to_pickle(f"hours-{SET}-{OWN}.pkl")
rng=np.random.default_rng(7); nI=len(I); W=np.stack([np.bincount(rng.integers(0,nI,nI),minlength=nI) for _ in range(2000)]); ix={n:i for i,n in enumerate(I)}
def ranged(iss,a,b):
    """Mean of b-a (gain of a over b) with its 90 % range, drawing whole issue days."""
    g=pd.DataFrame(dict(i=pd.Series(iss).map(ix).values,d=np.asarray(b-a))).dropna().groupby("i").d.agg(["sum","count"]).reindex(range(nI),fill_value=0); v=(W@g["sum"].values)/np.maximum(W@g["count"].values,1); return g["sum"].sum()/g["count"].sum(),*np.percentile(v,[5,95])
def table(title,m,o,cols,ks,err=lambda p,o:abs(p-o)):
    print(f"\n{title}"); print("day      cases  "+"  ".join(f"{c:>7s}" for c in cols)+"   own better than: "+"  ".join(c for c in list(cols)[1:]))
    for name,kk in ks:
        x=d[m&d.k.isin(kk)&d[o].notna()]; req=[v for c,v in cols.items() if c!="nws"]; x=x[x[req].notna().all(axis=1)]
        if len(x)<20: continue
        E={c:err(x[v],x[o]) for c,v in cols.items()}; g=[]
        for c in list(cols)[1:]:
            if E[c].notna().sum()<20: g.append(f"{c} -"); continue
            q=ranged(x.issue,E["own"].where(E[c].notna()),E[c]); g.append(f"{c} {q[0]:+.3g} ({q[1]:+.3g} to {q[2]:+.3g})")
        print(f"{name:7s} {len(x):6d}  "+"  ".join(f"{E[c].mean():7.3g}" for c in cols)+"   "+"  ".join(g))
K=[("today",[0]),("1",[1]),("2",[2]),("3",[3]),("4-5",[4,5]),("6-7",[6,7]),("8-9",[8,9])]; am=(d.k>0)|d.am; later=[("1-3",[1,2,3]),("4-7",[4,5,6,7])]
hi=dict(own="own_hi",mix="mix_hi",best="bhi",blend="nhi",nws="fH"); lo=dict(own="own_lo",mix="mix_lo",best="blo",blend="nlo",nws="fL"); wx=dict(own="own_wx",mix="mix_wx",best="bwx",blend="nwx",nws="fwx"); gx=dict(own="own_gx",mix="mix_gx",best="bgx",blend="ngx",nws="fgx")
print(SET,nI,"issue times,",N,"airports"); table("HIGH, average miss °F",am,"ohi",hi,K); table("LOW °F",d.k>0,"olo",lo,K[1:]); table("DAY'S STRONGEST WIND (official) mph",am,"owx",wx,K); table("…against the largest hourly report",d.k>0,"owh",wx,K[1:]); table("STRONGEST GUST mph",am,"ogx",gx,K)
br=lambda p,o:(p-o)**2; table("CHANCE OF RAIN, Brier score",am&(d.k>=0),"pop_wet",dict(own="own_p",mix="mix_p",best="pop_most",nws="pop_nws"),K,br)
table("RAIN AMOUNT mm",d.k>0,"orain",dict(own="own_rain",best="brain",blend="nrain",nws="frain"),K[1:])
b=d[(d.k.between(1,3))&d.pop_wet.notna()&d.own_p.notna()]; print("\nhow often it rained when we said (days 1-3):"," ".join(f"{int(100*q.left+.5)}-{int(100*q.right)}%: {100*g.pop_wet.mean():.0f} of 100 ({len(g)})" for q,g in b.groupby(pd.cut(b.own_p,[-.001,.1,.2,.3,.4,.5,.6,.7,.8,.9,1]))))
print("\nHOURS, average miss"); 
for v in("temp","wind","sky"):
    print(v); 
    for j,(x,y) in enumerate(BL):
        q=h[(h["var"]==v)&(h.lead==j)].set_index("issue").reindex(I).fillna(0); s="  ".join(f"{c} {q[c].sum()/max(1,q[c+'_n'].sum()):.2f}" for c in("own","mix","best","blend","nws") if q[c+"_n"].sum()>500); g=[]
        for c in("mix","best","nws"):
            if q[c+"_n"].sum()<500: continue
            bs=(W@q[c].values)/np.maximum(W@q[c+"_n"].values,1)-(W@q.own.values)/(W@q.own_n.values); g.append(f"{c} {np.percentile(bs,5):+.2f} to {np.percentile(bs,95):+.2f}")
        print(f"  {x}-{y} h: {s}   own better by: "+"; ".join(g))
A=d.k>0; print("\n=== EXTREMES (picked by what was observed: every forecast looks worse there)")
table("high of 20 °F or less: high",A&(d.ohi<=20),"ohi",hi,later); table("high of 20 °F or less: low",A&(d.ohi<=20),"olo",lo,later); table("low of 0 °F or less: low",A&(d.olo<=0),"olo",lo,later); table("high of 95 °F or more: high",A&(d.ohi>=95),"ohi",hi,later)
table("gust of 58 mph or more: gust",am&(d.ogx>=58),"ogx",gx,[("today",[0])]+later); table("1 inch of rain or more: amount mm",A&(d.orain>=25.4),"orain",dict(own="own_rain",best="brain",blend="nrain",nws="frain"),later); table("snow of 1 inch or more: amount in",A&(d.osnow>=1),"osnow",dict(own="own_snow",nws="nws_snow"),[("1-2",[1,2])]); table("snow of 6 inches or more: amount in",A&(d.osnow>=6),"osnow",dict(own="own_snow",nws="nws_snow"),[("1-2",[1,2])])
print("\nbias (forecast minus observed), days 1-3:"); 
for t,m,o,cs in(("high <=20: high",d.ohi<=20,"ohi",hi),("high <=20: low",d.ohi<=20,"olo",lo),("high >=95: high",d.ohi>=95,"ohi",hi),("own high <=25: high",d.own_hi<=25,"ohi",hi),("own high <=25: low",d.own_hi<=25,"olo",lo),("gust >=58",d.ogx>=58,"ogx",gx)):
    x=d[m&d.k.between(1,3)]; print(f"  {t} ({len(x)}, {x.issue.nunique()} days): "+"  ".join(f"{c} {(x[v]-x[o]).mean():+.1f}" for c,v in cs.items()))
print("gusts of 58+ on days 1-2: said at least 50 / false alarms (said 50, was under 45):",{c:(int(((x:=d[d.k.between(1,2)&d.ogx.notna()])[v][x.ogx>=58]>=50).sum()),int((x[v][x.ogx<45]>=50).sum())) for c,v in gx.items()},"of",int((d.k.between(1,2)&(d.ogx>=58)).sum()))
CO="ACV ACY AST BOS CRP DAB EYW GLS HSE ILM JFK LAX MIA MRY ORF PNS PVD PWM SAN SFO UIL".split(); ids=[r["id"] for r in P.ST]; co=d.s.map(lambda s:ids[int(s)] in CO)
table("COASTAL AIRPORTS (21): high",co&am,"ohi",hi,[("today",[0])]+later); table("COASTAL: low",co&A,"olo",lo,later); table("COASTAL: gust",co&am,"ogx",gx,later)
mo=d.s.map(lambda s:abs(float(P.T0["nbm_z"][int(s)]@P.T0["nbm_w"][int(s)])-float(P.T0["elev"][int(s)]))>=50); table(f"AIRPORTS 50 m OR MORE FROM THE GRID'S HEIGHT ({d[mo].s.nunique()}): high",mo&am,"ohi",hi,later); table("…low",mo&A,"olo",lo,later)
