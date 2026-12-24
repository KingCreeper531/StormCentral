"""A second, separate truth: the one-minute archive of the same airports (another feed: rain bucket in 0.01 inch steps and the sensor's own type, minute by minute). python3 oneminute.py <stick folder> <set>"""
import sys,os,json,gzip,csv,io,time,datetime as dt,urllib.request,urllib.parse
B=os.path.dirname(os.path.abspath(__file__))+"/../.."; S,which=sys.argv[1:3]; F=[f for f in json.load(open(f"{B}/{S}/frames.json"))["frames"] if f["set"]==which]
def get(u):
    for k in range(6):
        try:
            with urllib.request.urlopen(u,timeout=90) as r: return r.read().decode("utf8","replace")
        except Exception as e: time.sleep(5+10*k)
    return ""
have=None
for f in F:
    out=f"{B}/proof/data/one/{f['id']}.json"
    if os.path.exists(out): continue
    p=f"{B}/{S}/truth/{f['id']}.json.gz"
    while not os.path.exists(p): time.sleep(5)
    ids=[s["id"] for s in json.load(gzip.open(p))["stations"]]; ids=[i for i in ids if have is None or i in have]; T=dt.datetime.strptime(f["time"],"%Y-%m-%dT%H:%M:%SZ").replace(second=0); o={}
    for i in range(0,len(ids),200):
        q=[("station",x) for x in ids[i:i+200]]+[("vars","precip"),("vars","ptype"),("sts",(T-dt.timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%MZ")),("ets",(T+dt.timedelta(minutes=26)).strftime("%Y-%m-%dT%H:%MZ")),("sample","1min"),("what","view"),("tz","UTC"),("delim","comma")]
        for r in csv.DictReader(io.StringIO(get("https://mesonet.agron.iastate.edu/cgi-bin/request/asos1min.py?"+urllib.parse.urlencode(q)))):
            try: m=int((dt.datetime.strptime(r["valid(UTC)"],"%Y-%m-%d %H:%M")-T).total_seconds()/60)
            except Exception: continue
            o.setdefault(r["station"],{})[m]=[None if r["precip"] in("","M") else float(r["precip"]),r["ptype"]]
        time.sleep(.5)
    if have is None and len(o)>300: have=None
    json.dump(o,open(out,"w")); print(f["id"],len(ids),"asked,",len(o),"have one-minute data",flush=True)
