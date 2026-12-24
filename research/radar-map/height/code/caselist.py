"""Which volumes each case needs. hail: all that ended from 7 min before the hour to its end, radars within 200 km of the box. tops: the newest three before the airport radar's scan ends, within 230 km."""
import sys,json,math; sys.path.insert(0,"."); from s3 import *
from concurrent.futures import ThreadPoolExecutor
RS=json.load(open("../../stick/radars.json")); RS=[r for r in RS if r[0] not in("KLIX",)]+[["KLIX","LA",30.3367,-89.8256,7]]
C=json.load(open("../data/cases.json")); TC=json.load(open("../data/topcases.json")); TD=json.load(open("../data/tdwr.json"))
def near(la,lo,box):
    n,w,h,wd=box; a=min(n,max(n-h,la)); o=min(w+wd,max(w,lo)); return math.hypot((a-la)*111.2,(o-lo)*111.2*math.cos(math.radians(la)))
def sec(k): m=re.search(r"(\d{8})_(\d{6})",k); return dt.datetime.strptime(m[1]+m[2],"%Y%m%d%H%M%S")
def vols(s,a,b):
    r=[]
    for d in sorted({a.date(),b.date()}): r+=[(k,z) for k,m,z in ls(L2,f"{d:%Y/%m/%d}/{s}/",all=True) if not k.endswith("_MDM") and "_V0" in k]
    r=sorted((sec(k),k,z) for k,z in r); return [(t,(r[i+1][0] if i+1<len(r) and (r[i+1][0]-t).total_seconds()<900 else t+dt.timedelta(seconds=300)),k,z) for i,(t,k,z) in enumerate(r)]
def hail(c):
    a=dt.datetime.strptime(c["hour"],"%Y-%m-%dT%H:00Z"); b=a+dt.timedelta(hours=1); out=[]; S=[r[0] for r in RS if near(r[2],r[3],c["box"])<200]
    for s in S: out+=[(e,k,z) for t,e,k,z in vols(s,a-dt.timedelta(minutes=30),b) if a-dt.timedelta(minutes=7)<=e<=b+dt.timedelta(minutes=1)]
    return c["id"],S,[[k,z,int((e-a).total_seconds())] for e,k,z in sorted(out)]
def tops(c):
    la,lo=TD[c["s"]]; h=dt.datetime.strptime(c["h"],"%Y%m%d%H"); f=[k for k,m,z in ls(L3,f"{c['s']}_NET_{h:%Y_%m_%d_%H}")]
    if not f: return c["s"]+c["h"],None,[]
    from net import read; best=None
    for k in f[::2]:                      # the scan with the most storm in reach
        d=read(get(L3+"/"+k)); n=int((d["lv"]>=5).sum())
        if best is None or n>best[0]: best=(n,k,d["time"])
    T=best[2]; S=[r[0] for r in RS if math.hypot((r[2]-la)*111.2,(r[3]-lo)*111.2*math.cos(math.radians(la)))<300]; out=[]
    for s in S: v=[(e,k,z) for t,e,k,z in vols(s,T-dt.timedelta(minutes=40),T+dt.timedelta(minutes=12)) if T-dt.timedelta(minutes=12)<=e<=T+dt.timedelta(minutes=12)]; out+=v
    return c["s"]+c["h"],dict(net=best[1],time=T.strftime("%Y-%m-%dT%H:%M:%SZ"),radars=S),[[k,z,int((e-T).total_seconds())] for e,k,z in sorted(out)]
with ThreadPoolExecutor(6) as ex:
    if sys.argv[1]=="hail": r={i:dict(radars=S,vols=v) for i,S,v in ex.map(hail,[c for c in C if c["kind"]=="hail"])}
    else: r={i:dict(meta=m,vols=v) for i,m,v in ex.map(tops,TC)}
json.dump(r,open(f"../data/list_{sys.argv[1]}.json","w")); print(len(r),"cases",sum(len(x["vols"]) for x in r.values()),"volumes",round(sum(v[1] for x in r.values() for v in x["vols"])/1e9,1),"GB",{i:len(x["vols"]) for i,x in r.items()})
