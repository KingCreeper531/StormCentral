# Drew the storms for the eyes (list.csv, key.csv). Kept here to be read; SCRATCH was the work folder. The start number is in key.csv.
import sys;sys.path.insert(0,"/home/user/StormCentral/tools/tornado-early")
import os,json,secrets,hashlib,re,numpy as np,pandas as pd,requests,datetime as dt
import lost_low as X
from truth import km,moved
W,L,O=X.W,X.L,X.O
S="SCRATCH/";work=S+"work"
days=sorted(open(S+"d232.txt").read().split())
seed=secrets.randbits(64);rng=np.random.default_rng(seed)
names=json.load(open(L.HERE+"/../tornado-look/radars.json"));code=list(names);spot=np.array(list(names.values()),float)[:,:2]
tor=O.tornadoes(work);by={a["id"]:a for a in tor};ses=requests.Session()
war=[c for c in W.prepare.warnings(S+"warns")];why=X.basis(S+"warns/warn")
m=pd.read_parquet(S+"lost-low.parquet");t=pd.read_csv("results/low-but-warned-60.csv") if os.path.exists("results/low-but-warned-60.csv") else pd.read_csv(L.HERE+"/results/low-but-warned-60.csv")
t=t[(t.tornado_before=="no")&(t.warning_says=="radar indicated")&(t.radar_km<=100)];assert len(t)==18
q=pd.read_parquet(S+"share-all4.parquet",columns=["day","row","t","lat","lon","east","north","track","score"]);q["day"]=q.day.astype(str);q=q[q.day.isin(days)&(q.score>=0.002)];D={d:g.sort_values("t").reset_index(drop=True) for d,g in q.groupby("day")}
def best(g,r):
    k=g[(g.t>r.t-1800)&(g.t<=r.t)];s=r.t-k.t.to_numpy()
    a,o=moved(k.lat.to_numpy(),k.lon.to_numpy(),k.east.to_numpy()*s/1000,k.north.to_numpy()*s/1000)
    return float(k.score[km(a,o,r.lat,r.lon)<=10].max())
def radar(la,lo):
    d=km(la,lo,spot[:,0],spot[:,1]);i=int(np.argmin(d));return code[i],float(d[i])
def scans(c,T):
    n=set()
    for d in {dt.datetime.fromtimestamp(x,dt.timezone.utc).strftime("%Y/%m/%d") for x in (T-2100,T)}:
        z=ses.get("https://unidata-nexrad-level2.s3.amazonaws.com/",params={"list-type":2,"prefix":f"{d}/K{c}/"},timeout=60).text
        for a,b in re.findall(r"K%s(\d{8}_\d{6})(?:_V\d\d)?(?:\.gz)?</Key>"%c,z) and [(x,0) for x in re.findall(r"K%s(\d{8}_\d{6})"%c,z)]:
            n.add(dt.datetime.strptime(a,"%Y%m%d_%H%M%S").replace(tzinfo=dt.timezone.utc).timestamp())
    return sum(T-1800<=x<=T for x in n)
def look(la,lo,T):
    """The nearest radar within 120 km that has at least 4 scans in the half hour."""
    d=km(la,lo,spot[:,0],spot[:,1])
    for i in np.argsort(d)[:2]:
        if d[i]<=120:
            n=scans(code[i],T)
            if n>=4: return code[i],float(d[i]),n
    return None
def warned(la,lo,T):
    v=[c for c in war if c["t0"]<=T<c["t1"] and W.shapely.contains_xy(c["area"],lo,la)]
    return v
rows=[]
for a in t.itertuples():
    T0=int(pd.Timestamp(a.touchdown_utc,tz="UTC").timestamp());x=min((x for x in tor if abs(x["t0"]-T0)<60),key=lambda x:km(x["lat"],x["lon"],a.lat,a.lon));g=D[x["day"]]
    k=g[(g.t<=x["t0"]-300)&(g.t>x["t0"]-1200)]
    k=k[W.hits(x,*(k[c].to_numpy(float) for c in("t","lat","lon","east","north")))]
    if not len(k): print("case without a place",a.nr);continue
    k=k[k.t>k.t.max()-250];r=k.loc[k.score.idxmax()]
    u=look(r.lat,r.lon,r.t)
    if not u: print("no scans",a.nr);continue
    c,d,n=u;rows.append(dict(kind="tornado",case=a.nr,day=x["day"],t=r.t,lat=r.lat,lon=r.lon,radar=c,km=d,best=best(g,r),scans=n,begins=(x["t0"]-r.t)/60,warned=bool(warned(r.lat,r.lon,r.t))))
c=pd.DataFrame(rows);print(c.drop(columns=["day","lat","lon","t"]).round(2).to_string())
c.to_pickle(S+"eyes/cases.pkl")
# every ordinary place that could be drawn, thinned at random
P=[]
for d,g in D.items():
    b=W.B(d);h=g[(g.t>=b+1800)&(g.t<b+86400)&(g.score>=0.01)]
    if not len(h): continue
    h=h.sample(min(len(h),1500),random_state=int(rng.integers(2**31)))
    ok=np.ones(len(h),bool)
    for x in tor:
        if abs(x["t0"]-b-43200)<54000: ok&=~((h.t.to_numpy()>x["t0"]-3600)&(h.t.to_numpy()<x["t1"]+7200)&(np.minimum(km(h.lat.to_numpy(),h.lon.to_numpy(),x["lat"],x["lon"]),km(h.lat.to_numpy(),h.lon.to_numpy(),x["pieces"][-1][4],x["pieces"][-1][5]))<40))
    P.append(h[ok])
P=pd.concat(P).sample(frac=1,random_state=int(rng.integers(2**31))).reset_index(drop=True);print(len(P),"ordinary places")
rad=[radar(a,o) for a,o in zip(P.lat,P.lon)];P["radar"],P["km"]=zip(*rad);P=P[P.km<=120].reset_index(drop=True)
got=[]
far=lambda r:all(abs(r.t-x["t"])>5400 or km(r.lat,r.lon,x["lat"],x["lon"])>60 for x in rows+got)
band=lambda v:0 if v<60 else 1
for x in rows:
    for want in (True,False):
        for r in P.itertuples():
            if band(r.km)!=band(x["km"]) or r.score>x["best"]*1.4 or not far(r) or sum(y["day"]==r.day for y in got)>=2: continue
            z=best(D[r.day],r)
            if abs(np.log(z/x["best"]))>0.3: continue
            v=warned(r.lat,r.lon,r.t)
            if want!=bool(v) or (v and why.get(min(v,key=lambda c:c["t0"])["id"])!="radar indicated"): continue
            u=look(r.lat,r.lon,r.t)
            if not u or band(u[1])!=band(x["km"]): continue
            c,d,n=u
            got.append(dict(kind="ordinary",case=x["case"],day=r.day,t=r.t,lat=r.lat,lon=r.lon,radar=c,km=d,best=z,scans=n,begins=np.nan,warned=want));break
        else: print("nothing for",x["case"],want)
k=pd.DataFrame(rows+got);k=k.iloc[rng.permutation(len(k))].reset_index(drop=True);k.insert(0,"number",range(1,len(k)+1));k["seed"]=seed
k.to_pickle(S+"eyes/all.pkl")
print(k.groupby(["kind","warned"]).agg(n=("best","size"),best=("best","median"),km=("km","median"),scans=("scans","median"),days=("day","nunique")).round(2))
print("month",k.groupby("kind").t.apply(lambda s:pd.to_datetime(s,unit="s").dt.month.value_counts().sort_index().to_dict()))
