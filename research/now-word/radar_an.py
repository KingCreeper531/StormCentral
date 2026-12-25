# Tables for RADAR-RULE.md. Uses an.py's readers.
import json,bisect,sys,io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open("an.py").read())
RD=json.load(open("radar.json")); X=[]
def snow(x): return any("SN" in t or "SG" in t for t in x.split())
for a,b,km in P:
    if not os.path.exists(f"m/{a[0]}.csv"): continue
    ta,wa=met(a[0])
    for m in(1,4,7,10):
        if not os.path.exists(f"g/{a[0]}-{m}.json"): continue
        h=json.load(open(f"g/{a[0]}-{m}.json"))["hourly"]
        for t,c,mm in zip(h["time"],h["weather_code"],h["precipitation"]):
            if str(t) not in RD or c is None or mm is None: continue
            near=[k for k in range(bisect.bisect_left(ta,t-900),len(ta)) if ta[k]<=t+900][:12] if ta and ta[-1]>=t-900 else []
            if not near: continue
            k=min(near,key=lambda k:abs(ta[k]-t)); v=RD[str(t)][1][a[0]]
            if v<-900: X.append(None); continue
            X.append((D.datetime.fromtimestamp(t,U).date(),wet(wa[k]),snow(wa[k]),c>=51 and mm>=.1,"wet" if v>=20 else "faint" if v>=5 else "none",c,m))
print(len(X),"cases, without radar",X.count(None)); X=[x for x in X if x]
print("wet",sum(x[1] for x in X),"days",len({x[0] for x in X}),"places",len(P))
for r in("wet","faint","none"):
    for f in(1,0): q=[(x[0],x[1]) for x in X if x[4]==r and x[3]==f]; print(f"radar {r:5} forecast {'wet' if f else 'dry'}: fell {ci(q)}")
for n,g in(("forecast",lambda x:x[3]),("radar 20",lambda x:x[4]=="wet"),("radar 5",lambda x:x[4]!="none")):
    s=[x for x in X if g(x)]; w=[x for x in X if x[1]]; print(f"{n}: says wet -> fell {ci([(x[0],x[1]) for x in s])} | fell -> it said so {ci([(x[0],bool(g(x))) for x in w])}, snow {ci([(x[0],bool(g(x))) for x in w if x[2]])}, rain {ci([(x[0],bool(g(x))) for x in w if not x[2]])}")
q=[x for x in X if x[3] and x[4]=="none"]; print("no echo, forecast wet, by code:",sorted((x[5],x[1]) for x in q))
