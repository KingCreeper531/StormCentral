"""New moments nobody has used: pure draw of day, hour, minute over Jan 1, 2025 to Dec 22, 2026, before any report or map is looked at. At least 3 days away from every moment of the two earlier lists and from each other."""
import json,random,datetime as dt,os
B=os.path.dirname(os.path.abspath(__file__))+"/../../"; used=[dt.datetime.strptime(f["time"][:10],"%Y-%m-%d") for r in("stick","stick-reach") for f in json.load(open(B+r+"/frames.json"))["frames"]]
r=random.Random(20261224); F=[]; N=24
while len(F)<N:
    t=dt.datetime(2025,1,1)+dt.timedelta(seconds=r.randrange(721*86400)); d=t.replace(hour=0,minute=0,second=0)
    if any(abs((d-u).days)<4 for u in used): continue
    used.append(d); F.append(dict(id=f"p{len(F)+1:02d}-{t:%y%m%d-%H}",case=f"p{len(F)+1:02d}",name="random moment",kind={12:"winter",1:"winter",2:"winter",3:"spring",4:"spring",5:"spring",6:"summer",7:"summer",8:"summer"}.get(t.month,"autumn"),set="practice",time=t.strftime("%Y-%m-%dT%H:%M:%SZ")))
json.dump(dict(note=__doc__,frames=F),open(B+"stick-proof/frames.json","w"),indent=1); [print(f["id"],f["time"],f["kind"]) for f in F]
