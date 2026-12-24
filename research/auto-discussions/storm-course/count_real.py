import sys,glob,os,numpy as np,pandas as pd
from scipy.spatial import cKDTree
from concurrent.futures import ProcessPoolExecutor as P
S=os.path.dirname(os.path.abspath(__file__)); KM=111.195; NEAR=16.1
def day(d,n=60000):
    fs=[pd.read_csv(f,na_values=["None"],on_bad_lines="skip") for f in sorted(glob.glob(f"{S}/raw/{d}-*.csv")) if os.path.getsize(f)>200]
    a=pd.concat(fs); a["t"]=pd.to_datetime(a.VALID.astype(str),format="%Y%m%d%H%M",errors="coerce").values.astype("datetime64[m]").astype(float)
    for c in("LAT","LON","DRCT","SKNT","MAX_DBZ","POSH","MAX_SIZE","RANGE"): a[c]=pd.to_numeric(a[c],errors="coerce")
    a=a.dropna(subset=["t","LAT","LON"]).drop_duplicates(["NEXRAD","STORM_ID","t"]).sort_values(["NEXRAD","STORM_ID","t"]).reset_index(drop=True)
    lat0=38.; a["x"]=a.LON*KM*np.cos(np.radians(a.LAT)); a["y"]=a.LAT*KM  # x only for differences in one latitude
    key=(a.NEXRAD+a.STORM_ID.astype(str)).values; t=a.t.values
    jump=np.hypot((np.diff(a.LAT)*KM),np.diff(a.LON)*KM*np.cos(np.radians(a.LAT.values[1:])))
    new=np.r_[True,(key[1:]!=key[:-1])|(np.diff(t)>20)|(jump>np.maximum(12,np.diff(t)*2.6))]
    trk=np.cumsum(new); a["trk"]=trk
    start=np.flatnonzero(new); first=start[trk-1]; end=np.r_[start[1:],len(a)][trk-1]
    a["age"]=t-t[first]
    rng=np.random.default_rng(int(d.replace("-","")))
    ok=np.flatnonzero((a.t.values>a.t.min()+30)&(a.t.values<a.t.max()-70))
    i=rng.choice(ok,min(n,len(ok)),replace=False)
    lat=a.LAT.values;lon=a.LON.values
    sp=a.SKNT.values[i]*1.852/60; hd=np.radians((a.DRCT.values[i]+180)%360)
    bad=~np.isfinite(sp)|((a.DRCT.values[i]==0)&(a.SKNT.values[i]==0)); s0=np.where(bad,0,sp); h0=np.where(bad,0,hd)
    ux,uy=np.sin(h0),np.cos(h0)
    # now: 5 min on; the place r km from there
    r=rng.uniform(5,60,len(i))*1.609344; b=rng.uniform(0,2*np.pi,len(i)); px=r*np.sin(b);py=r*np.cos(b)  # place seen from where the cell is now
    A=2. if os.environ.get('OLD') else 0.; along=px*ux+py*uy-A*s0; cross=px*uy-py*ux # + : the place is right of the track
    clat=np.cos(np.radians(lat[i])); T0=t[i]+3
    plat=lat[i]+(uy*s0*3+py)/KM; plon=lon[i]+(ux*s0*3+px)/KM/clat
    came=np.zeros(len(i),bool); last=np.zeros(len(i)); mind=np.full(len(i),1e9); pdx=np.full(len(i),np.nan);pdy=pdx.copy()
    for k in range(1,41):
        j=i+k; good=j<np.minimum(end[i],len(a)); jj=np.where(good,j,0); dt=t[jj]-T0
        good&=(dt<=60); 
        if not good.any(): break
        dd=np.hypot((lat[jj]-plat)*KM,(lon[jj]-plon)*KM*clat); g=good&(dt>0)
        ex=(lon[jj]-plon)*KM*clat; ey=(lat[jj]-plat)*KM; w=g&(dd<mind); pdx=np.where(w,ex,pdx); pdy=np.where(w,ey,pdy); mind=np.where(w,dd,mind); last=np.where(g,np.maximum(last,dt),last)
    came=mind<=NEAR
    # any strong cell, by a tree in space and time (1 min = 100 km apart in steps would be wrong: query in space, then check times)
    st=np.flatnonzero(a.MAX_DBZ.values>=50); co=np.cos(np.radians(lat))
    sub=rng.choice(len(i),min(15000,len(i)),replace=False); anyc=np.full(len(i),np.nan)
    tr=cKDTree(np.c_[lat[st]*KM,lon[st]*KM*.8]); q=tr.query_ball_point(np.c_[plat[sub]*KM,plon[sub]*KM*.8],NEAR*1.35)
    for s,c in zip(sub,q):
        c=st[np.array(c,int)] if c else np.array([],int)
        c=c[(t[c]>T0[s])&(t[c]<=T0[s]+60)] if len(c) else c
        anyc[s]=float((np.hypot((lat[c]-plat[s])*KM,(lon[c]-plon[s])*KM*clat[s])<=NEAR).any()) if len(c) else 0.
    # how the cell really moved before now: over the last 15-35 min of its track
    back=np.full(len(i),-1)
    for k in range(1,16):
        j=i-k; g=(j>=first[i]); jj=np.where(g,j,0); dt=t[i]-t[jj]; back=np.where(g&(dt<=30),jj,back)
    return pd.DataFrame(dict(day=d,kt=np.where(bad,np.nan,a.SKNT.values[i]),ux=ux,uy=uy,pdx=pdx,pdy=pdy,r=np.hypot(along,cross),along=along,cross=cross,came=came,last=last,mind=mind,anyc=anyc,age=a.age.values[i],dbz=a.MAX_DBZ.values[i],posh=a.POSH.values[i],size=a.MAX_SIZE.values[i],rng=a.RANGE.values[i],back=back>=0))
if __name__=="__main__":
    out=sys.argv[1]
    with P(4) as p: d=pd.concat(p.map(day,sys.argv[2:]))
    d.to_pickle(f"{S}/{out}.pkl"); print(len(d)); print(d.groupby("day").agg(n=("r","size"),kt=("kt","median"),nomotion=("kt",lambda x:x.isna().mean()),first=("age",lambda x:(x==0).mean())).round(2))
