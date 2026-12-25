"""Earlier volumes for the practice moments, and a NEW exam draw (exam2) for strongest echo and tops: same rules as topcases.py, days not used before. -> ../data/list_tops2.json, topcases2.json, tops_box2.json, feed_tops2.json; truth and NOAA -> comp2.npz"""
import sys,csv,io,json,random,math,struct,collections; sys.path.insert(0,"."); from s3 import *; import net,mrms,numpy as np
from concurrent.futures import ThreadPoolExecutor
from caselist2 import near,sec,vols,RS
old=json.load(open("../data/topcases.json")); sites=json.load(open("../data/tdwr.json")); L0=json.load(open("../data/list_tops.json")); random.seed(29)
R=[]
for y in (2021,2022):
    for m in range(4,10):
        u=f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/lsr.py?sts={y}-{m:02d}-01T00:00Z&ets={y}-{m+1:02d}-01T00:00Z&fmt=csv"
        for x in csv.DictReader(io.StringIO(get(u,100).decode("utf8","replace"))):
            if x["TYPETEXT"] in("HAIL","TSTM WND GST","TSTM WND DMG"):
                try: R.append((x["VALID"],float(x["LAT"]),float(x["LON"])))
                except ValueError: pass
        time.sleep(1)
by=collections.Counter()
for v,la,lo in R:
    for s,(a,o) in sites.items():
        if math.hypot((la-a)*111,(lo-o)*111*math.cos(math.radians(a)))<60: by[(s,v[:10])]+=1
c=sorted(k for k,n in by.items() if n>=3); random.shuffle(c); days={g["h"][:8] for g in old}; got=[]; used=collections.Counter()
for s,h in c:
    if used[s]>=1 or h[:8] in days: continue
    T=dt.datetime.strptime(h,"%Y%m%d%H"); f=[k for k,m,z in ls(L3,f"{s}_NET_{T:%Y_%m_%d_%H}")]
    if not f or not ls(L3,f"{s}_NCR_{T:%Y_%m_%d_%H}"): continue
    got.append(dict(s=s,h=h,set="exam2")); used[s]+=1; days.add(h[:8])
    if len(got)==18: break
print(len(c),"candidates, drawn",[g["s"]+g["h"] for g in got],flush=True); O={}; L={}; B={}
def one(g):
    i=g["s"]+g["h"]; la,lo=sites[g["s"]]; T0=dt.datetime.strptime(g["h"],"%Y%m%d%H"); best=None
    for k in [k for k,m,z in ls(L3,f"{g['s']}_NET_{T0:%Y_%m_%d_%H}")][::2]:
        d=net.read(get(L3+"/"+k)); q=int((d["lv"]>=5).sum())
        if best is None or q>best[0]: best=(q,k,d)
    d=best[2]; T=d["time"]; return i,lay(i,T,best[1],d,la,lo)
def lay(i,T,key,d,la,lo):
    S=[r[0] for r in RS if math.hypot((r[2]-la)*111.2,(r[3]-lo)*111.2*math.cos(math.radians(la)))<300]; out=[]
    for s in S:
        v=[(int((e-T).total_seconds()),k,z) for t,e,k,z in vols(s,T-dt.timedelta(minutes=50),T+dt.timedelta(minutes=12)) if e<=T+dt.timedelta(seconds=360)]; keep=v[-1:]
        w=[x for x in v if x[0]<=150][-2:]; out+=[x for x in v if x in keep or x in w or x in v[-2:]]
    c=min((abs((dt.datetime.strptime(k[-19:],"%Y_%m_%d_%H_%M_%S")-T).total_seconds()),k) for h in {T-dt.timedelta(minutes=5),T+dt.timedelta(minutes=5)} for k,m,z in ls(L3,f"{i[:3]}_NCR_{h:%Y_%m_%d_%H}")); n=net.read(get(L3+"/"+c[1])); box=[round(d["lat"]+1.2,2),round(d["lon"]-1.5,2),2.4,3.0]; Z={i+"|net":d["lv"],i+"|at":np.array([d["lat"],d["lon"],d["h"]]),i+"|box":np.array(box),i+"|ncr":n["lv"]}
    return dict(net=key,time=T.strftime("%Y-%m-%dT%H:%M:%SZ"),radars=S),[[k,z,e] for e,k,z in sorted(out)],box,Z,T
def noaa(i,T,box):
    r={}
    for nm,q,lags in(("noaa","MergedReflectivityQCComposite_00.50",(2,6)),("top18","EchoTop_18_00.50",(2,4,8)),("L3","LVL3_HREET_00.50",(2,4,6))):
        for lag in lags:
            f=mrms.newest(q,T+dt.timedelta(minutes=lag),slack=3)
            if f: v,a,o,st=mrms.read(get(MR+"/"+f[0])); r[f"{i}|{nm}{lag}"]=mrms.cut(v,a,o,st,box).astype(np.float32)
    return r
with ThreadPoolExecutor(4) as ex:
    for i,(m,v,b,Z,T) in ex.map(one,got): L[i]=dict(meta=m,vols=v); B[i]=b; O.update(Z); O.update(noaa(i,T,b)); print(i,m["time"],len(m["radars"]),"radars",len(v),"volumes, squares with 20,000 ft",int((Z[i+"|net"]>=5).sum()),flush=True)
    P=[g for g in old if g["set"]=="practice" and L0.get(g["s"]+g["h"],{}).get("meta")]
    def prac(g): i=g["s"]+g["h"]; T=dt.datetime.strptime(L0[i]["meta"]["time"],"%Y-%m-%dT%H:%M:%SZ"); la,lo=sites[g["s"]]; d=net.read(get(L3+"/"+L0[i]["meta"]["net"])); return i,lay(i,T,L0[i]["meta"]["net"],d,la,lo)
    for i,(m,v,b,Z,T) in ex.map(prac,P): L[i]=dict(meta=m,vols=v); B[i]=b; O.update(Z); O.update(noaa(i,T,b)); print(i,len(v),flush=True)
json.dump(L,open("../data/list_tops2.json","w")); json.dump(P+got,open("../data/topcases2.json","w")); json.dump(B,open("../data/tops_box2.json","w")); np.savez_compressed("../data/comp2.npz",**O)
f=[[k,z] for x in L.values() for k,z,e in x["vols"] if not os.path.exists("../data/tops/"+k.split("/")[-1]+".b.gz")] if (os:=__import__("os")) else 0; json.dump(f,open("../data/feed_tops2.json","w")); print(len(f),"volumes to load",sum(z for k,z in f)/1e9,"GB")
