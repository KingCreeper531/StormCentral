# Tables for NO-ECHO-RULE.md. Uses an.py's readers.
import json,bisect,io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open("an.py").read())
RD=json.load(open("noecho.json")); S=json.load(open("sites.json")); X=[]; no=C.Counter()
def far(a): return min(111.2*math.hypot(a[1]-la,(a[2]-lo)*math.cos(math.radians(a[1]))) for _,la,lo in S)
import math
kind=lambda c:"thunder" if c>=95 else "freezing" if c in(56,57,66,67) else "snow" if 71<=c<=77 or c>84 else "drizzle" if c<56 else "rain"
for a,b,km in P:
    if not os.path.exists(f"m/{a[0]}.csv"): continue
    ta,wa=met(a[0]); r=far(a)
    for m in(1,4,7,10):
        if not os.path.exists(f"g/{a[0]}-{m}.json"): continue
        h=json.load(open(f"g/{a[0]}-{m}.json"))["hourly"]
        for t,c,mm in zip(h["time"],h["weather_code"],h["precipitation"]):
            if str(t) not in RD or c is None or mm is None or c<51 or mm<.1: continue
            i=bisect.bisect_left(ta,t-900); near=[k for k in range(i,min(i+12,len(ta))) if ta[k]<=t+900]
            if not near: no["no report"]+=1; continue
            stamp=D.datetime.strptime(RD[str(t)][0],"%Y%m%d-%H%M%S").replace(tzinfo=U).timestamp()
            if t-stamp>900: no["old picture"]+=1; continue
            v2,v10,low=RD[str(t)][1][a[0]]
            if low<-900: no["no radar cover"]+=1; continue
            k=min(near,key=lambda k:abs(ta[k]-t)); X.append(dict(day=D.datetime.fromtimestamp(t,U).date(),dry=not wet(wa[k]),v=v2,v10=v10,kind=kind(c),m=m,km=r,mm=mm,w=wa[k],p=a[0]))
print(len(X),"cases,",dict(no),"days",len({x["day"] for x in X}))
show=lambda n,q:print(f"{n}: dry {ci([(x['day'],x['dry']) for x in q])}")
for n,g in(("20 dBZ+",lambda x:x["v"]>=20),("5 to 20",lambda x:5<=x["v"]<20),("no echo",lambda x:x["v"]<5)): show(n+", all kinds",[x for x in X if g(x)])
N=[x for x in X if x["v"]<5]; M=[x for x in N if x["kind"] in("drizzle","rain") and x["km"]<=200]
print("\nTHE RULE, up to 200 km"); show("drizzle and rain",M)
for k in("drizzle","rain"): show(k,[x for x in M if x["kind"]==k])
show("Jan+Apr",[x for x in M if x["m"]<5]); show("Jul+Oct",[x for x in M if x["m"]>5])
print("\nSHOWN TOO")
for m in(1,4,7,10): show(f"month {m}",[x for x in M if x["m"]==m])
for k in("snow","freezing","thunder"): show(k,[x for x in N if x["kind"]==k])
for lo,hi in((0,100),(100,200),(200,900)): show(f"{lo}-{hi} km",[x for x in N if x["kind"] in("drizzle","rain") and lo<x["km"]<=hi])
show("nothing within 10 km either",[x for x in M if x["v10"]<5]); show("echo within 10 km",[x for x in M if x["v10"]>=5])
for lo,hi in((.1,.3),(.3,1),(1,99)): show(f"forecast {lo} to {hi} mm",[x for x in M if lo<=x["mm"]<hi])
print("it fell:",[(x["kind"],x["m"],x["p"],x["w"],x["mm"],round(x["km"])) for x in M if not x["dry"]])
print("places",len({x["p"] for x in M}),C.Counter(x["p"] for x in M).most_common(5))
