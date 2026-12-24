"""How old is a map really? For radars with rain around them, which raw scan of that radar does the map look like most? python3 age.py [--maps noaa:base,noaa:hsr,v1] [frame ...]"""
import sys,os,json,datetime as dt,numpy as np
from concurrent.futures import ThreadPoolExecutor
import stick as S; from stick import *; sys.path.insert(0,R+"/../../t"); from s3 import ls,get,ktime,L3; import l3read as X
def box(la,lo,r=80,step=1.5):
    y=np.arange(-r,r+.1,step); yy,xx=np.meshgrid(y,y,indexing="ij"); d=np.hypot(yy,xx); a=la+yy/111.2; return a,lo+xx/111.2/np.cos(np.radians(a)),d
def like(m,v):
    """how alike two fields are (dBZ, nothing = 0), over cells where the map (m) has 10 dBZ or more, so birds a map took out do not count against it"""
    a=np.where(np.isnan(m)|(m<0),0,m); b=np.where(np.isnan(v)|(v<0),0,v); k=a>=10
    return np.corrcoef(a[k],b[k])[0,1] if k.sum()>300 else np.nan
def scans(site,p,T,mins=24):
    r=[]
    for t in {T.replace(minute=0),T-dt.timedelta(minutes=mins)}: r+=ls(L3,f"{site}_{p}_{t:%Y_%m_%d_%H}")
    r=sorted({x[0]:x for x in r if 0<=(T-ktime(x[0])).total_seconds()<=mins*60}.values(),key=lambda x:x[0]); o=[]
    for x in r:
        try: o.append((ktime(x[0]),X.read(get(L3+"/"+x[0]))))
        except Exception as e: pass
    return o
if __name__=="__main__":
    A=sys.argv[1:]; MAPS=["noaa:base","noaa:hsr"]
    if A[:1]==["--maps"]: MAPS=A[1].split(","); A=A[2:]
    N="newest scan there"; F=[f for f in frames("practice") if (not A or f["id"] in A) and all(os.path.exists(f"{R}/maps/noaa/{f['id']}.base.grib2.gz") for _ in(0,))]; res={m:[] for m in MAPS+[N]}; Q=json.load(open(R+"/radars.json")); sa=np.array([[q[2],q[3]] for q in Q])
    for f in F:
        T=when(f); G={m:load(m,f) for m in MAPS}; keys=json.load(open(f"{R}/keys/{f['id']}.json")) if os.path.exists(f"{R}/keys/{f['id']}.json") else {}
        if any(g is None for g in G.values()): continue
        ref=G.get("noaa:base") or load("noaa:base",f); c=[]
        for q in Q:
            if not keys.get(q[0]): continue
            a,o,d=box(q[2],q[3],80,6); v=dbz(ref.at(a,o)); c.append((np.nanmean((v>=20)&(d<80)),q))
        c=[q for s,q in sorted(c,key=lambda x:-x[0])[:10] if s>.05]
        def one(q):
            a,o,d=box(q[2],q[3]); others=np.min([km(a,o,z[2],z[3]) for z in Q if z[0]!=q[0]],axis=0); k=(d>12)&(d<80)&(d<others); a,o=a[k],o[k]; sc=scans(q[0][1:],"N0B",T); out={}
            if len(sc)<3: return q[0],None
            V=[X.sample(z,a,o) for _,z in sc]
            for m,g in G.items():
                M=dbz(g.at(a,o)); l=[like(M,v) for v in V]
                if np.isnan(l).any(): return q[0],None
                i=int(np.argmax(l)); e=sorted(l)[-2]; out[m]=((T-sc[i][0]).total_seconds(),l[i],l[i]-e)
            out["newest scan there"]=(keys[q[0]]["N0B"][2],1,1); return q[0],out
        with ThreadPoolExecutor(4) as ex: r=[x for x in ex.map(one,c) if x[1]]
        for s,o in r:
            for m in res:
                if m=="newest scan there" or o[m][2]>=.01: res[m].append(o[m][0])     # only where one scan clearly fits best
        print(f["id"],"stated age s",{m:round(float(np.median(g.age))) for m,g in G.items()},"|","; ".join(s+" "+", ".join(f"{m} {o[m][0]:.0f} ({o[m][1]:.2f})" for m in MAPS)+f", newest {o[N][0]}" for s,o in r),flush=True)
    for m,a in res.items(): print(m,len(a),"radar moments, age in minutes 10/50/90%:",np.round(np.percentile(a,[10,50,90])/60,1) if a else "-")
