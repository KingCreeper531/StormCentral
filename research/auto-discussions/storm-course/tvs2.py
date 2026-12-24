import pandas as pd,numpy as np,glob,os
e=pd.read_pickle("tor.pkl"); e=e[e["min"]>=4]; days=list(e.cd.value_counts().head(44).index); K=111.195; out=[]
for n,day in enumerate(days):
    a=pd.concat([pd.read_csv(f,na_values=["None"],on_bad_lines="skip") for f in glob.glob(f"raw/{day}-*.csv") if os.path.getsize(f)>200]); a["t"]=pd.to_datetime(a.VALID.astype(str),format="%Y%m%d%H%M"); a=a[(a.SKNT>=8)&a.TVS.isin(["TVS","ETVS"])]
    for i,q in enumerate(e[e.cd==day].itertuples()):
        def off(k,delay):
            T=k.t+pd.Timedelta(minutes=delay); f=((T-q.BEGIN)/(q.END-q.BEGIN)).values; la=q.BEGIN_LAT+f*(q.END_LAT-q.BEGIN_LAT); lo=q.BEGIN_LON+f*(q.END_LON-q.BEGIN_LON); N=(la-k.LAT.values)*K; E=(lo-k.LON.values)*K*np.cos(np.radians(la)); h=np.radians((k.DRCT.values+180)%360); return E*np.sin(h)+N*np.cos(h),E*np.cos(h)-N*np.sin(h),(f>=0)&(f<=1)
        if not len(a): continue
        A0,R0,_=off(a,0); near=np.hypot(A0,R0)<=20
        for dl in (0,3,5,7,9,12):
            A,R,on=off(a,dl); m=near&on; out+= [(n%2,day,i,dl,x,y) for x,y in zip(A[m],R[m])]
d=pd.DataFrame(out,columns="half day tor delay al ri".split()); d["r"]=np.hypot(d.al,d.ri)
for h in(0,1):
    for dl,z in d[d.half==h].groupby("delay"): print(f"half {h} | {dl:2d} min after the listed time | n {len(z)} of {z.groupby(['day','tor']).ngroups} | along {z.al.median():+.1f} km, right {z.ri.median():+.1f} | behind {(z.al<0).mean():.0%} | right {(z.ri>0).mean():.0%} | distance median {z.r.median()/1.609:.1f} mi, 80% within {z.r.quantile(.8)/1.609:.1f} mi, over 2 mi {(z.r>3.2).mean():.0%}")
