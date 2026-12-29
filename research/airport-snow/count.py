import json,csv,bisect,collections as C,datetime as D,random,os,sys
P=json.load(open("pairs.json")); U=D.timezone.utc
W=("DZ","RA","SN","SG","PL","GR","GS","UP")
wet=lambda x:any(t and not t.startswith(("VC","BL","DR")) and any(w in t.lstrip("+-") for w in W) for t in x.split())
snow=lambda x:any(w in x for w in("SN","SG","PL","FZ"))
def met(s):
    o=[]
    for r in csv.DictReader(open(f"m/{s}.csv")): o.append((int(D.datetime.strptime(r["valid"],"%Y-%m-%d %H:%M").replace(tzinfo=U).timestamp()),r["wxcodes"] or ""))
    o.sort(); return [t for t,_ in o],[w for _,w in o]
def ci(q):
    by=C.defaultdict(lambda:[0,0])
    for d,w in q: by[d][0]+=w; by[d][1]+=1
    v=list(by.values())
    if not v: return "-"
    random.seed(1); o=sorted(sum(a for a,_ in s)/sum(b for _,b in s) for s in([random.choice(v) for _ in v] for _ in range(400)))
    return f"{100*sum(a for a,_ in v)/sum(b for _,b in v):.0f} ({100*o[10]:.0f}-{100*o[389]:.0f}) n={len(q)}, {len(v)} days"
R=[]
for a,b,km in P:
    if not all(os.path.exists(f"m/{x[0]}.csv") for x in(a,b)): continue
    (ta,wa),(tb,wb)=met(a[0]),met(b[0])
    for m in(1,4,7,10):
        f=f"g/{a[0]}-{m}.json"
        if not os.path.exists(f): continue
        h=json.load(open(f))["hourly"]
        for t,c,mm,cl,te in zip(h["time"],h["weather_code"],h["precipitation"],h["cloud_cover"],h["temperature_2m"]):
            if None in(c,mm,cl,te): continue
            i=bisect.bisect_left(ta,t-900); near=[k for k in range(i,min(i+8,len(ta))) if ta[k]<=t+900]
            j=bisect.bisect_right(tb,t)-1
            if not near or j<0 or t-tb[j]>4500: continue
            k=min(near,key=lambda k:abs(ta[k]-t))
            R.append(dict(km=km,m=m,day=D.datetime.fromtimestamp(t,U).date(),here=wet(wa[k]),fc=c>=51 and mm>=.1,there=wet(wb[j]),sn=snow(wb[j]),age=(t-tb[j])/60,cl=cl,te=te,p=a[0]))
print(len(R),"hours,",len({r["p"] for r in R}),"pairs, months",C.Counter(r["m"] for r in R))
D0=[r for r in R if not r["fc"]]; S=[r for r in D0 if r["there"]]
halves=(("Jan+Jul",(1,7)),("Apr+Oct",(4,10)))
show=lambda n,q:print(f"{n}: fell at the place {ci([(r['day'],r['here']) for r in q])}")
print("\nFORECAST DRY, AIRPORT REPORTS")
for n,ms in halves:
    for lo,hi in((0,10),(10,20),(20,30),(30,41)): show(f"  {n} {lo}-{hi} km",[r for r in S if lo<=r["km"]<hi and r["m"] in ms])
show("  snow or ice there",[r for r in S if r["sn"]]); show("  rain there",[r for r in S if not r["sn"]])
for lo,hi in((0,15),(15,30),(30,45),(45,60),(60,76)): show(f"  report {lo} to {hi} min old",[r for r in S if lo<=r["age"]<hi])
show("forecast dry, airport dry",[r for r in D0 if not r["there"]])
print("\nWHEN IT'S ASKED: cloud in the forecast, reports missed below it, of 100; and pages not asked, of 100 dry ones")
for lim in(10,20,30,40,50):
    print(" under",lim,"%:",*(f"{n}: missed {100*sum(r['cl']<lim for r in S if r['m'] in ms)/max(1,sum(r['m'] in ms for r in S)):.1f}, not asked {100*sum(r['cl']<lim for r in D0 if r['m'] in ms)/max(1,sum(r['m'] in ms for r in D0)):.0f};" for n,ms in halves), f"snow missed {100*sum(r['cl']<lim for r in S if r['sn'])/max(1,sum(r['sn'] for r in S)):.1f}")
print("reports beside a dry forecast, of 100 hours",round(100*len(S)/len(D0),1))
