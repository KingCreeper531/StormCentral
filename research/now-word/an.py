import json,csv,random,os,bisect,collections as C,datetime as D
P=json.load(open("pairs.json")); U=D.timezone.utc
WET=("DZ","RA","SN","SG","PL","GR","GS","UP","IC")
def wet(x): return any(t and not t.startswith("VC") and not t.startswith(("BL","DR")) and any(w in t.lstrip("+-") for w in WET) for t in x.split())
def met(s):
    o=[]
    for r in csv.DictReader(open(f"m/{s}.csv")): o.append((int(D.datetime.strptime(r["valid"],"%Y-%m-%d %H:%M").replace(tzinfo=U).timestamp()),r["wxcodes"] or ""))
    o.sort(); return [t for t,_ in o],[w for _,w in o]
def ci(q):
    by=C.defaultdict(lambda:[0,0])
    for d,w in q: by[d][0]+=w; by[d][1]+=1
    v=list(by.values())
    if not v: return "-"
    random.seed(1); o=sorted(sum(a for a,_ in s)/sum(b for _,b in s) for s in([random.choice(v) for _ in v] for _ in range(400))); return f"{100*sum(a for a,_ in v)/sum(b for _,b in v):.0f} ({100*o[10]:.0f}-{100*o[389]:.0f}) n={len(q)} days={len(v)}"
R=[]
for a,b,km in P:
    if not(os.path.exists(f"m/{a[0]}.csv") and os.path.exists(f"m/{b[0]}.csv")): continue
    ta,wa=met(a[0]); tb,wb=met(b[0])
    for m in(1,4,7,10):
        f=f"g/{a[0]}-{m}.json"
        if not os.path.exists(f): continue
        h=json.load(open(f))["hourly"]
        for t,c,mm in zip(h["time"],h["weather_code"],h["precipitation"]):
            if c is None or mm is None: continue
            i=bisect.bisect_left(ta,t-900); near=[k for k in range(i,min(i+8,len(ta))) if abs(ta[k]-t)<=900]
            j=bisect.bisect_right(tb,t)-1
            if not near or j<0 or t-tb[j]>3600: continue
            k=min(near,key=lambda k:abs(ta[k]-t))
            R.append((km,m,D.datetime.fromtimestamp(t,U).date(),wet(wa[k]),c>=51 and mm>=.1,wet(wb[j]),c,wb[j]))
print(len(R),"hours, pairs",len({r[0] for r in R}))
for lo,hi in((0,10),(10,20),(20,30),(30,41)):
    for nm,ms in(("Jan+Jul",(1,7)),("Apr+Oct",(4,10))):
        q=[r for r in R if lo<=r[0]<hi and r[1] in ms]
        print(f"{lo}-{hi} km {nm}: airport wet, forecast dry -> wet here {ci([(r[2],r[3]) for r in q if r[5] and not r[4]])} | airport dry, forecast wet -> dry here {ci([(r[2],not r[3]) for r in q if r[4] and not r[5]])} | both wet {ci([(r[2],r[3]) for r in q if r[4] and r[5]])} | both dry {ci([(r[2],r[3]) for r in q if not r[4] and not r[5]])}")
