"""Do listed storms move as fast as the list says? The same storm later in the list (its own clock), along and across its listed motion."""
import sys,glob,os,numpy as np,pandas as pd
from concurrent.futures import ProcessPoolExecutor as P
S=os.path.dirname(os.path.abspath(__file__)); KM=111.195
def day(d):
    a=pd.concat([pd.read_csv(f,na_values=["None"],on_bad_lines="skip") for f in glob.glob(f"{S}/raw/{d}-*.csv") if os.path.getsize(f)>200])
    a["t"]=pd.to_datetime(a.VALID.astype(str),format="%Y%m%d%H%M",errors="coerce").values.astype("datetime64[m]").astype(float)
    for c in("LAT","LON","DRCT","SKNT","MAX_DBZ"): a[c]=pd.to_numeric(a[c],errors="coerce")
    a=a.dropna(subset=["t","LAT","LON"]).drop_duplicates(["NEXRAD","STORM_ID","t"]).sort_values(["NEXRAD","STORM_ID","t"]).reset_index(drop=True)
    key=(a.NEXRAD+a.STORM_ID.astype(str)).values;t=a.t.values;jump=np.hypot(np.diff(a.LAT)*KM,np.diff(a.LON)*KM*np.cos(np.radians(a.LAT.values[1:])))
    new=np.r_[True,(key[1:]!=key[:-1])|(np.diff(t)>20)|(jump>np.maximum(12,np.diff(t)*2.6))]; trk=np.cumsum(new); st=np.flatnonzero(new); age=t-t[st[trk-1]]; out=[]
    v=a.SKNT.values*1.852/60; h=np.radians((a.DRCT.values+180)%360); ok=(a.SKNT.values>=10)&np.isfinite(h)
    for k in range(1,14):
        i=np.arange(len(a)-k); j=i+k; dt=t[j]-t[i]; g=ok[i]&(trk[i]==trk[j])&(dt<=62)
        i,j,dt=i[g],j[g],dt[g]; x=(a.LON.values[j]-a.LON.values[i])*KM*np.cos(np.radians(a.LAT.values[i])); y=(a.LAT.values[j]-a.LAT.values[i])*KM
        out.append(pd.DataFrame(dict(day=d,dt=dt,kt=a.SKNT.values[i],age=age[i],dbz=a.MAX_DBZ.values[i],along=x*np.sin(h[i])+y*np.cos(h[i]),right=x*np.cos(h[i])-y*np.sin(h[i]),v=v[i])))
    return pd.concat(out)
if __name__=="__main__":
    with P(4) as p: d=pd.concat(p.map(day,sys.argv[1:])).reset_index(drop=True)
    d["ratio"]=d.along/(d.v*d["dt"]); d["late"]=(d.along-d.v*d["dt"])/d.v
    q=lambda x: pd.Series(dict(n=len(x),ratio=x.ratio.median(),ahead_min=x.late.median(),p10=x.late.quantile(.1),p90=x.late.quantile(.9),right_km=x.right.median()))
    for nm,c in(("minutes later",pd.cut(d["dt"],[0,7,12,17,22,31,45,62])),("speed",pd.cut(d.kt,[9,15,20,30,40,50,90])),("age of the track",pd.cut(d.age,[-1,0,10,20,40,900])),("strength",pd.cut(d.dbz,[0,45,55,60,80]))):
        e=d if nm=="minutes later" else d[d["dt"].between(17,31)]
        print(nm); print(e.groupby(c,observed=True).apply(q,include_groups=False).round(2).to_string())
    e=d[d["dt"].between(17,31)]; print(e.groupby("day").apply(q,include_groups=False).round(2).to_string())
