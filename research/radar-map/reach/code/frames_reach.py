"""My own moments: far and mountain storms, clear nights. Hours from station reports only (pick_hours.py), minute and second drawn. set reach = tune, set check = sealed until the end."""
import json,random
h=json.load(open("../data/hours.json")); R="../../stick-reach/frames.json"; F=[f for f in json.load(open(R))["frames"] if f["set"]=="practice"]; r=random.Random(77)
cl={"tune":["2026-01-20 09","2025-02-25 10","2026-04-21 06","2025-09-28 05","2026-08-28 06"],"check":["2026-02-05 10","2025-01-22 10","2026-09-10 05","2025-10-05 05","2025-11-06 06","2026-07-28 08"]}
for s in("tune","check"):
    L=[(k.split()[1],x,"far and mountains") for k,v in h.items() if k.startswith(s) for x in v if x]+[(x[:10],x,"clear night") for x in cl[s]]
    for d,x,kind in L:
        c=("c" if s=="check" else "r")+("clear" if kind[0]=="c" else "west")+d[2:].replace("-",""); F.append(dict(id=c+"-"+x[2:10].replace("-","")+"-"+x[11:],case=c,name=kind+" "+d,kind=kind,set="reach" if s=="tune" else "check",time=f"{x[:10]}T{x[11:]}:{r.randrange(60):02d}:{r.randrange(60):02d}Z"))
json.dump(dict(frames=F),open(R,"w"),indent=1); print(len(F),[ (f["id"],f["time"]) for f in F if f["set"]!="practice"])
