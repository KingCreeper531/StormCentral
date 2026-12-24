"""How many river and state gauges (HADS/DCP) give rain by the hour, through mesonet's station lists and one hour's data. Serial on purpose."""
import sys,json,collections; sys.path.insert(0,"."); from s3 import *
import csv,io
tot=0; r={}
for st in ("OK","KY","CO","CA","NC","IA"):
    j=json.loads(get(f"https://mesonet.agron.iastate.edu/geojson/network/{st}_DCP.geojson",60)); n=len(j["features"]); on=sum(1 for f in j["features"] if f["properties"].get("online")); 
    u=f"https://mesonet.agron.iastate.edu/cgi-bin/request/hads.py?network={st}_DCP&stations=_ALL&sts=2026-06-14T00:00Z&ets=2026-06-14T06:00Z&what=txt&delim=comma&threshold=-99"
    t=time.time(); 
    try: s=get(u,90).decode("utf8","replace")
    except Exception as e: print(st,n,on,repr(e)[:100]); continue
    rows=list(csv.DictReader(io.StringIO(s))); 
    if not rows: print(st,n,on,"empty",s[:100]); continue
    cols=[c for c in rows[0] if c and c.startswith(("PP","PC"))]; have=collections.Counter()
    for c in cols: have[c]=len({x["station"] for x in rows if x.get(c) not in(None,"","M")})
    anyp={x["station"] for x in rows for c in cols if x.get(c) not in(None,"","M")}; print(st,"stations",n,"online",on,"with rain",len(anyp),dict(have.most_common(6)),"MB",round(len(s)/1e6,1),round(time.time()-t,1),"s",flush=True); time.sleep(3)
