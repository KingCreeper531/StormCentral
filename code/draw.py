"""Draws the moments. Only station reports are looked at, never a radar map. python3 draw.py exam|train"""
import sys,json,random,calendar; sys.path.insert(0,"code"); from iem import *; from concurrent.futures import ThreadPoolExecutor
which=sys.argv[1]; D=dt.datetime
SET=dict(exam=(20261224,[(2023,12)]+[(2024,m) for m in range(1,12)],2,4),train=(555,[(2024,12)]+[(2025,m) for m in range(1,13)]+[(2026,m) for m in range(1,12)],3,8))
seed,months,per,dry=SET[which]; r=random.Random(seed); USED=[D(2024,9,27)]
if which=="exam": NO=lambda t:any(abs((t-u).days)<=2 for u in USED)
else: NO=lambda t:False
jobs=[]; k=0
for y,m in months:
    for i in range(per):
        g="WME"[k%3]; k+=1; n=calendar.monthrange(y,m)[1]; jobs.append(dict(kind="rain",month=(y,m),region=g,tries=[(d,r.randrange(24),r.randrange(60),r.randrange(60)) for d in r.sample(range(1,n+1),n)]))
for i in range(dry):
    y,m=months[(1+i*len(months)//dry)%len(months)]; n=calendar.monthrange(y,m)[1]; jobs.append(dict(kind="dry night",month=(y,m),region="all",tries=[(d,r.randrange(4,12),r.randrange(60),r.randrange(60)) for d in r.sample(range(1,n+1),n)]))
def work(j):
    best=None
    for d,h,mi,s in j["tries"]:
        t=D(*j["month"],d,h,mi,s)
        if NO(t): continue
        w=wet_share(t.replace(minute=0,second=0)); a,n=w[j["region"]]
        ok=(a>=12 and a>=.06*n) if j["kind"]=="rain" else a<=.04*n
        if ok: j["t"]=t; j["wet"]=w; return j
        if j["kind"]=="rain" and a/n>j.get("most",0): j["most"]=a/n; best=(t,w)
    j["t"],j["wet"]=best; print("no day passed, the wettest hour drawn:",best[0],j["region"]); return j
with ThreadPoolExecutor(4) as ex: J=list(ex.map(work,jobs))
F=[]
for j in J:
    if "t" not in j: print("nothing for",j["month"],j["region"]); continue
    t=j["t"]; F.append(dict(id=f"{t:%y%m%d-%H%M}",time=f"{t:%Y-%m-%dT%H:%M:%SZ}",kind=j["kind"],region=j["region"],set=which,case=f"{t:%y%m%d}",wet=j["wet"]))
F.sort(key=lambda f:f["time"]); json.dump(dict(seed=seed,frames=F),open(f"data/{which}.json","w"),indent=1); print(len(F)); [print(f["time"],f["kind"],f["region"],f["wet"]) for f in F]
