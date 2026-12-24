import pandas as pd,numpy as np,glob,os
e=pd.read_pickle("tor.pkl"); e=e[e["min"]>=4]; days=list(e.cd.value_counts().head(44).index); K=111.195; out=[]
for n,day in enumerate(days):
    a=pd.concat([pd.read_csv(f,na_values=["None"],on_bad_lines="skip") for f in glob.glob(f"raw/{day}-*.csv") if os.path.getsize(f)>200]); a["t"]=pd.to_datetime(a.VALID.astype(str),format="%Y%m%d%H%M")
    a=a[a.SKNT>=8]; x=e[e.cd==day]
    for late in (0,2):
        T=a.t+pd.Timedelta(minutes=late)
        for i,q in enumerate(x.itertuples()):
            k=a[(T>=q.BEGIN)&(T<=q.END)]
            if not len(k): continue
            f=((k.t+pd.Timedelta(minutes=late)-q.BEGIN)/(q.END-q.BEGIN)).values; la=q.BEGIN_LAT+f*(q.END_LAT-q.BEGIN_LAT); lo=q.BEGIN_LON+f*(q.END_LON-q.BEGIN_LON)
            N=(la-k.LAT.values)*K; E=(lo-k.LON.values)*K*np.cos(np.radians(la)); h=np.radians((k.DRCT.values+180)%360); r=np.hypot(N,E)
            al=E*np.sin(h)+N*np.cos(h); ri=E*np.cos(h)-N*np.sin(h); m=r<=25
            for A,R,r_,tv,kt,rg in zip(al[m],ri[m],r[m],k.TVS.values[m],k.SKNT.values[m],k.RANGE.values[m]): out.append((n%2,day,i,late,A,R,r_,tv,kt,rg))
d=pd.DataFrame(out,columns="half day tor late al ri r tvs kt rng".split()); d.to_pickle("tvs.pkl")
def say(z,l):
    if len(z)<30: return
    b=z.al<0; g=z.ri>0; print(f"{l:44s} n {len(z):5d} of {z.groupby(['day','tor']).ngroups:4d} tornadoes | along {z.al.median():+.1f} right {z.ri.median():+.1f} km | behind {b.mean():.0%} right {g.mean():.0%} both {(b&g).mean():.0%} ahead-left {((~b)&(~g)).mean():.0%} | distance median {z.r.median():.1f} km, 80% within {z.r.quantile(.8):.1f}, within 5 km {(z.r<=5).mean():.0%}")
for late in(0,2):
    print("listed time +",late)
    for h in(0,1):
        z=d[(d.late==late)&(d.half==h)]; tv=z[z.tvs.isin(["TVS","ETVS"])]; say(tv,f"half {h}: any TVS within 25 km"); say(tv[tv.r<=15],f"half {h}: TVS within 15 km"); say(z[(z.tvs=="TVS")&(z.r<=15)],f"half {h}: TVS only"); say(z[(z.tvs=="ETVS")&(z.r<=15)],f"half {h}: ETVS only"); say(z[~z.tvs.isin(["TVS","ETVS"])&(z.r<=15)],f"half {h}: storms without")
z=d[(d.late==2)&d.tvs.isin(["TVS","ETVS"])&(d.r<=15)]
for a,b in((8,20),(20,35),(35,50),(50,90)): say(z[z.kt.between(a,b)],f"{a}-{b} kt")
for a,b in((0,60),(60,100),(100,200)): say(z[z.rng.between(a,b)],f"radar {a}-{b} km")
