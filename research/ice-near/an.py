import json,sys,random,re
from collections import defaultdict
def load(m):
    C=json.load(open(f"cases-{m}.json"));H=json.load(open(f"hrrr-{m}.json"));ix={p:i for i,p in enumerate(H["pts"])}
    for c in C:
        v=H["v"].get(str(c["t"]//3600000)); i=ix[c["p"]]; c["pr"]=v["p"][i] if v else None; c["cl"]=v.get("c",[None]*9999)[i] if v else None; c["day"]=c["t"]//86400000
        if v and "t" in v: c["ft"]=v["t"][i]-273.15
    return C
def rate(L,f):
    n=len(L)
    if not n: return "   -      0"
    k=sum(map(f,L)); d=defaultdict(lambda:[0,0])
    for c in L: d[c["day"]][0]+=bool(f(c)); d[c["day"]][1]+=1
    D=list(d.values()); r=random.Random(1); b=sorted((lambda s:100*sum(x[0] for x in s)/sum(x[1] for x in s))([r.choice(D) for _ in D]) for _ in range(1000))
    return f"{100*k/n:3.0f} ({b[25]:.0f}-{b[974]:.0f}) n{n} d{len(D)}"
anyf=lambda c:c["T"]["any"] or c["T"]["ts"]; ice=lambda c:c["T"]["ice"]; fz=lambda c:c["T"]["fz"]; ts=lambda c:c["T"]["ts"]; tsv=lambda c:c["T"]["ts"] or c["T"]["vc"]
def table(C,key,truths,extra=lambda c:True):
    dry=[c for c in C if c["pr"] is not None and c["pr"]<0.1 and extra(c)]; al=[c for c in C if c["pr"] is not None and c.get(key) and extra(c)]
    A=[c for c in dry if c.get(key)]
    rows=[("dry forecast, all",A),("all forecasts",al)]
    for lo,hi in((0,8),(8,16),(16,25),(25,40)): rows.append((f" {lo}-{hi} km",[c for c in A if lo<=c[key]["km"]<hi]))
    for lo,hi in((0,15),(15,30),(30,60),(60,76)): rows.append((f" {lo}-{hi} min",[c for c in A if lo<=c[key]["age"]<hi]))
    for a,b in((0,150),(150,500)): rows.append((f" height {a}-{b} m",[c for c in A if a<=c[key]["dz"]<b]))
    rows.append((" rank 1-3",[c for c in A if c[key]["rank"]<=3])); rows.append((" rank 4+",[c for c in A if c[key]["rank"]>3]))
    for n,L in rows: print(f"  {n:20}"," | ".join(f"{t}: {rate(L,f)}" for t,f in truths))
for m in("feb","dec"):
    C=load(m); W=lambda c:c["temp"] is None or c["temp"]<=2
    print("=====",m,"ICE near, place 2 C or colder"); table(C,"ice",[("anything",anyf),("ice",ice)],W)
    print("== ICE PELLETS near (no FZ)"); table([c for c in C if not c["ice"]],"pl",[("anything",anyf),("ice",ice)],W)
    own=[c for c in C if c["T"]["fz"] and c["pr"] is not None]; od=[c for c in own if c["pr"]<.1]
    print("own freezing rain",len(own),"forecast dry",len(od),"of these ice report to hear",rate(od,lambda c:bool(c["ice"])),"| rank<=3",rate(od,lambda c:bool(c["ice"]) and c["ice"]["rank"]<=3),"| clouds<20",rate(od,lambda c:(c["cl"] or 0)<20))
    b=[c for c in C if c.get("base") and c["pr"] is not None and c["pr"]<.1 and not c["wet"]]; print("base none reported: anything",rate(b,anyf),"ice",rate(b,ice))
C=load("aug"); print("===== aug THUNDER"); table(C,"ts",[("rain or thunder",anyf),("thunder",ts),("thunder or vicinity",tsv)])
b=[c for c in C if c.get("base") and c["pr"] is not None and c["pr"]<.1 and not c["wet"]]; print("base:",rate(b,anyf),rate(b,tsv))
o=[c for c in C if c["T"]["ts"] and c["pr"] is not None]; d=[c for c in o if c["pr"]<.1]; print("own thunder",len(o),"dry fc",len(d),"heard",rate(d,lambda c:bool(c["ts"])),"clouds<20",rate(d,lambda c:(c["cl"] or 0)<20))
