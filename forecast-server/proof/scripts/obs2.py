"""Observations as arrays: hourly on UTC hours, daily by local date. °C, m/s, mm."""
import csv,datetime as D,glob,gzip,numpy as np,pandas as pd
ST=[r["id"] for r in csv.DictReader(open("stations.csv"))]; ix={s:i for i,s in enumerate(ST)}; T0=D.datetime(2024,12,2,tzinfo=D.timezone.utc).timestamp(); NHR=753*24; N=len(ST)
t=np.full((N,NHR),np.nan,"f4"); w=t.copy(); g=t.copy(); c=t.copy(); r=t.copy(); mx=t.copy(); mn=t.copy()
SK={"CLR":0,"SKC":0,"NSC":0,"NCD":0,"FEW":19,"SCT":44,"BKN":75,"OVC":100,"VV":100}
for f in sorted(glob.glob("obs/h/*.gz")):
    d=pd.read_csv(f,low_memory=False); d["e"]=(pd.to_datetime(d.valid,utc=True)-pd.Timestamp(T0,unit="s",tz="UTC")).dt.total_seconds(); d=d[(d.e>=-1800)&(d.e<NHR*3600-1800)]
    d["s"]=d.station.map(ix); d=d.dropna(subset=["s"]); d["s"]=d.s.astype(int); d["h"]=np.floor((d.e+1800)/3600).astype(int); d["off"]=(d.e-d.h*3600).abs()
    a=d.dropna(subset=["tmpf"]).sort_values("off").drop_duplicates(["s","h"]); a=a[a.off<=1800]; t[a.s,a.h]=(a.tmpf-32)/1.8
    b=d.dropna(subset=["sknt"]).sort_values("off").drop_duplicates(["s","h"]); w[b.s,b.h]=b.sknt*.514444
    sk=pd.concat([d[k].map(SK) for k in("skyc1","skyc2","skyc3","skyc4")],axis=1).max(axis=1); d["sk"]=sk; b=d.dropna(subset=["sk"]).sort_values("off").drop_duplicates(["s","h"]); c[b.s,b.h]=b.sk
    # Rain and the strongest gust of the hour that ends at h; the hourly report comes some minutes before it.
    d["he"]=np.ceil(d.e/3600).astype(int); q=d[(d.he>=0)&(d.he<NHR)]; d["gx"]=d[["gust","peak_wind_gust"]].max(axis=1); q=d[(d.he>=0)&(d.he<NHR)]
    m=q.groupby(["s","he"]).agg(p=("p01i","max"),g=("gx","max"),a=("tmpf","max"),i=("tmpf","min")); s_,h_=m.index.get_level_values(0),m.index.get_level_values(1); r[s_,h_]=m.p.fillna(0)*25.4; g[s_,h_]=m.g*.514444; mx[s_,h_]=(m.a-32)/1.8; mn[s_,h_]=(m.i-32)/1.8
d=pd.read_csv("obs/daily.csv",na_values=["None","M"]); d["s"]=d.station.map(ix); d=d.dropna(subset=["s"]); d["k"]=(pd.to_datetime(d.day)-pd.Timestamp("2024-12-02")).dt.days; d=d[(d.k>=0)&(d.k<753)]; s_=d.s.astype(int).values; k=d.k.values
out={}
for n,col,fn in(("hi","max_temp_f",lambda x:(x-32)/1.8),("lo","min_temp_f",lambda x:(x-32)/1.8),("rain","precip_in",lambda x:x*25.4),("wx","max_wind_speed_kts",lambda x:x*.514444),("gx","max_wind_gust_kts",lambda x:x*.514444),("snow","snow_in",lambda x:x*2.54)):
    a=np.full((N,753),np.nan,"f4"); a[s_,k]=fn(pd.to_numeric(d[col],errors="coerce").values); out[n]=a
print({n:float(np.isfinite(a).mean().round(3)) for n,a in dict(t=t,w=w,g=g,c=c,r=r,**out).items()}); print("hi>60C or lo<-55",(out["hi"]>55).sum(),(out["lo"]<-55).sum())
np.savez("truth.npz",T0=T0,t=t,w=w,g=g,c=c,r=r,mx=mx,mn=mn,**out)
