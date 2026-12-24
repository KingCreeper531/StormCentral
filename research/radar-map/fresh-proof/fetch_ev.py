"""One test hour at an airport radar: the raw scans of the normal radars around it, cleaned, with motion; the airport radar's own scans; NOAA's maps a viewer had. python3 fetch_ev.py <event id>  -> ev/<id>.npz"""
import sys,os,json,re,subprocess,shutil,time,datetime as dt,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../t"); sys.path.insert(0,H+"/../stick/code"); from s3 import *; import l3read as X; from mrms import read
from concurrent.futures import ThreadPoolExecutor
E0=dt.datetime(1970,1,1); sec=lambda d:(d-E0).total_seconds(); KA=4/3*6371.0088
def km(la,lo,A,B): return 12742*np.arcsin(np.sqrt(np.sin(np.radians(A-la)/2)**2+np.cos(np.radians(la))*np.cos(np.radians(A))*np.sin(np.radians(B-lo)/2)**2))
def hours(a,b):
    t=a.replace(minute=0,second=0)
    while t<=b: yield t; t+=dt.timedelta(hours=1)
def main(ev):
    out=H+"/ev/"+ev["id"]+".npz"; os.makedirs(H+"/ev",exist_ok=True)
    if os.path.exists(out): return
    raw=H+"/tmp/"+ev["id"]; shutil.rmtree(raw,ignore_errors=True); os.makedirs(raw); T0=dt.datetime.fromisoformat(ev["day"])+dt.timedelta(hours=ev["hour"]); T1=T0+dt.timedelta(hours=1); a,b=T0-dt.timedelta(minutes=25),T1+dt.timedelta(minutes=12)
    tz=ls(L3,f"{ev['tdwr']}_TZ0_{T0:%Y_%m_%d_%H}"); tz=[x for x in tz if x[2]>3000]; tz=[tz[i] for i in sorted({min(range(len(tz)),key=lambda i:abs((ktime(tz[i][0])-T0).total_seconds()-60*u)) for u in range(3,60,5)})]; first=X.read(get(L3+"/"+tz[0][0])); la,lo=first["lat"],first["lon"]
    # radars whose beam is the lowest somewhere within 60 km of the airport radar
    Q=json.load(open(H+"/../stick/radars.json")); y=np.arange(-60,61,10); yy,xx=np.meshgrid(y,y,indexing="ij"); gla=la+yy/111.2; glo=lo+xx/111.2/np.cos(np.radians(gla))
    near=[q for q in Q if km(la,lo,q[2],q[3])<330]; lists={}
    def lst(a):
        c,p=a; r=[]
        for t in hours(a0,b): r+=ls(L3,f"{c}_{p}_{t:%Y_%m_%d_%H}")
        return a,[x for x in r if a0<=ktime(x[0])<=b]
    a0=a
    with ThreadPoolExecutor(8) as ex: N0=dict(ex.map(lst,[(q[0][1:],"N0B") for q in near]))
    on=[q for q in near if len(N0[(q[0][1:],"N0B")])>=6]; hh=np.array([q[4]/1000+(lambda d:KA*np.cos(np.radians(.5))/np.cos(np.radians(.5)+d/KA)-KA)(km(gla,glo,q[2],q[3])) for q in on]); own=sorted({on[i][0][1:] for i in np.unique(hh.argmin(0))}); a0=a-dt.timedelta(minutes=20)
    with ThreadPoolExecutor(8) as ex: L=dict(ex.map(lst,[(c,p) for c in own for p in("N0H","EET")]))
    F=sum([N0[(c,"N0B")] for c in own],[])+sum([v for v in L.values()],[])
    def g(x):
        try: open(raw+"/"+x[0],"wb").write(get(L3+"/"+x[0]))
        except Exception as e: print("lost",x[0])
    with ThreadPoolExecutor(8) as ex: list(ex.map(g,F)); TZ=list(ex.map(lambda x:(x,get(L3+"/"+x[0])),tz))
    r=subprocess.run(["nice","-n","19","node","--max-old-space-size=1500",H+"/out/prep.mjs",raw,raw+"/o"],capture_output=True,text=True); print(ev["id"],own,len(F),"files","%.0f MB"%(sum(x[2] for x in F)/1e6),r.stdout.strip()[-200:],r.stderr[-300:],flush=True)
    put={x[0]:(x[1]-ktime(x[0])).total_seconds() for x in F}; Z={}; meta=[]
    for f in sorted(os.listdir(raw+"/o")):
        if not f.endswith(".json"): continue
        m=json.load(open(raw+"/o/"+f)); v=np.fromfile(raw+"/o/"+f[:-5]+".bin",np.uint8).reshape(720,m["gates"])[:,:1000]; k=f"{m['site']}_N0B_"+dt.datetime.fromtimestamp(m["t"],dt.timezone.utc).strftime("%Y_%m_%d_%H_%M_%S"); w=put.get(k,90); m["put"]=m["t"]+(w if 0<=w<600 else 90); Z["s%d"%len(meta)]=v; meta.append(m)
    tm=[]
    for (k,m,s),by in TZ:
        try: d=X.read(by)
        except Exception: continue
        D=np.zeros((720,d["D"].shape[1]),np.uint8); r_=d["lut"][np.arange(720)*5+2]; D[r_>=0]=d["D"][r_[r_>=0]]; Z["t%d"%len(tm)]=np.clip(np.where(d["tab"][D]<-90,0,(d["tab"][D]+32)*2+2),0,254).astype(np.uint8); tm.append(dict(t=sec(ktime(k)),put=sec(m),el=d["el"],first=d["first"]*d["gate"],gate=d["gate"],h=d["h"]))
    # six moments, ten minutes apart, each at an airport radar scan: what file of NOAA's could a viewer have had then?
    ts=np.array([x["t"] for x in tm]); pick=sorted({int(np.abs(ts-sec(T0)-u*60).argmin()) for u in(3,13,23,33,43,53)}); nm=[]
    P={"base":"MergedBaseReflectivityQC_00.50","hsr":"SeamlessHSR_00.00"}; cache={}
    for p in P:
        c=[]
        for t in hours(T0-dt.timedelta(minutes=30),T1): c+=ls(MR,f"CONUS/{P[p]}/{t:%Y%m%d}/MRMS_{P[p]}_{t:%Y%m%d-%H}")
        c=[(sec(dt.datetime.strptime(re.search(r"_(\d{8}-\d{6})\.",k).group(1),"%Y%m%d-%H%M%S")),sec(m),k) for k,m,s in c]
        for i in pick:
            te=ts[i]; q=[(f,k) for f,m,k in c if f+(m-f if 0<=m-f<300 else 66)<=te]
            if not q: continue
            f,k=max(q)
            if k not in cache:
                try: fn=raw+"/m.gz"; open(fn,"wb").write(get(MR+"/"+k)); v,o=read(fn); j=int(round((o["lat1"]-la)/o["di"])); n=int(round((lo-o["lon1"])/o["di"])); h=int(round(.95/o["di"])); w=int(round(1.35/o["di"])); u=v[max(0,j-h):j+h+1,max(0,n-w):n+w+1]; cache[k]=len(nm); Z["n%d"%len(nm)]=np.where(u<=-998,255,np.where(u<=-90,0,np.clip(np.round((u+32)*2)+2,2,254))).astype(np.uint8); nm.append(dict(p=p,t=f,lat0=o["lat1"]-max(0,j-h)*o["di"],lon0=o["lon1"]+max(0,n-w)*o["di"],d=o["di"]))
                except Exception as e: print("noaa file broken",k,e); continue
            tm[i].setdefault("noaa",{})[p]=cache[k]
    np.savez_compressed(out,meta=json.dumps(dict(ev=ev,lat=la,lon=lo,scans=meta,tdwr=tm,noaa=nm,pick=pick)),**Z); shutil.rmtree(raw,ignore_errors=True); print(ev["id"],"%.1f MB"%(os.path.getsize(out)/1e6),len(meta),"scans",len(tm),"airport scans",flush=True)
if __name__=="__main__":
    E={e["id"]:e for e in json.load(open(H+"/events.json"))}
    for i in sys.argv[1:] or E:
        t=time.time()
        try: main(E[i])
        except Exception as e: import traceback; print(i,"FAILED",repr(e)); traceback.print_exc()
        print("%.0f s"%(time.time()-t),flush=True)
