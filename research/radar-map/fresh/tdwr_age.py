"""How old would the newest low scan be with the airport radars added? Lists only. python3 tdwr_age.py"""
import sys,os,json,datetime as dt,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../t"); from s3 import *; from concurrent.futures import ThreadPoolExecutor
E0=dt.datetime(1970,1,1); sec=lambda d:(d-E0).total_seconds(); R=[]
def one(e):
    m=json.loads(str(np.load(f"{H}/ev/{e['id']}.npz")["meta"])); la,lo=m["lat"],m["lon"]; q=min(json.load(open(H+"/../stick/radars.json")),key=lambda q:(q[2]-la)**2+((q[3]-lo)*.8)**2); T0=dt.datetime.fromisoformat(e["day"])+dt.timedelta(hours=e["hour"]); L={}
    for n,p in((e["tdwr"],"TZ0"),(q[0][1:],"N0B")):
        r=[]
        for h in(-1,0): r+=ls(L3,f"{n}_{p}_{T0+dt.timedelta(hours=h):%Y_%m_%d_%H}")
        L[p]=np.array(sorted((sec(ktime(k)),sec(w)) for k,w,s in r))
    t=np.arange(sec(T0),sec(T0)+3600,10.); 
    def age(x): x=x[np.argsort(x[:,1])]; b=np.maximum.accumulate(x[:,0]); i=np.searchsorted(x[:,1],t,"right")-1; return np.where(i>=0,t-b[np.clip(i,0,None)],np.nan)
    a,b=age(L["N0B"]),age(L["TZ0"]); z=L["TZ0"]; return e["mode"],e["tdwr"],float(np.nanmean(a)),float(np.nanmean(b)),float(np.nanmean(np.fmin(a,b))),float(np.median(np.diff(z[:,0]))),float(np.median(z[:,1]-z[:,0]))
ev=[e for e in json.load(open(H+"/events.json")) if os.path.exists(f"{H}/ev/{e['id']}.npz")]
with ThreadPoolExecutor(4) as ex: R=[r for r in ex.map(lambda e:(lambda:one(e))(),ev) if r]
for m in("storms","wide"):
    q=np.array([r[2:] for r in R if r[0]==m]); 
    if len(q): print(m,len(q),"hours: newest normal low scan %.1f min old on average, airport radar's %.1f, newest of both %.1f | airport radar: a low scan every %.0f s, in the store after %.0f s"%(*np.nanmean(q[:,:3],0)/60,*np.nanmedian(q[:,3:],0)))
