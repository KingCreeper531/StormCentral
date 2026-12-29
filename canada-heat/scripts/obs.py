"""Reports of the airports (Iowa State, a month at a time, one request a minute) and hourly temperatures of the places (Environment Canada).
usage, in the data folder: obs.py choosing | closed | today. "closed" only after the choice is pushed (RULES.md)."""
import json,os,sys,time,urllib.request as U,urllib.parse as Q
PART={"choosing":[(2020,12),(2022,3)],"closed":[(2024,11),(2025,10)],"today":[(2026,11),(2026,12)]}[sys.argv[1]]
P=json.load(open("places.json")); A=sorted({x["icao"] for p in P for x in p["near"]})
months=[]; y,m=PART[0]
while (y,m)<=PART[1]: months.append((y,m)); y,m=(y,m+1) if m<12 else (y+1,1)
def ask(u):
    for wait in (60,300,900,0):
        try: return U.urlopen(U.Request(u,headers={"User-Agent":"weather-page-test"}),timeout=180).read()
        except Exception as e:
            print(repr(e)[:100],flush=True)
            if not wait: raise
            time.sleep(wait)
os.makedirs("obs",exist_ok=True)
nxt=lambda y,m:(y,m+1) if m<12 else (y+1,1)
for p in P:
    fn=f"obs/e-{sys.argv[1]}-{p['id']}.json"
    if os.path.exists(fn): continue
    a,b=months[0],nxt(*months[-1]); rows=[]; off=0
    while True:
        d=json.loads(ask("https://api.weather.gc.ca/collections/climate-hourly/items?"+Q.urlencode({"f":"json","CLIMATE_IDENTIFIER":p["id"],"datetime":f"{a[0]}-{a[1]:02}-01/{b[0]}-{b[1]:02}-01","limit":5000,"offset":off,"sortby":"LOCAL_DATE","properties":"UTC_DATE,TEMP,TEMP_FLAG","skipGeometry":"true"})))
        rows+=[(f["properties"].get("UTC_DATE"),f["properties"].get("TEMP"),f["properties"].get("TEMP_FLAG")) for f in d["features"]]
        off+=5000
        if len(d["features"])<5000: break
        time.sleep(2)
    json.dump(rows,open(fn+".part","w")); os.rename(fn+".part",fn); print(p["id"],p["name"],len(rows),rows[:1],rows[-1:],flush=True); time.sleep(2)
for y,m in months:
    fn=f"obs/m-{y}-{m:02}.csv"
    if os.path.exists(fn): continue
    b=nxt(y,m)
    t=ask("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?"+Q.urlencode([("station",s) for s in A]+[("data","metar"),("year1",y),("month1",m),("day1",1),("year2",b[0]),("month2",b[1]),("day2",1),("tz","Etc/UTC"),("format","onlycomma"),("latlon","no"),("missing","empty"),("trace","T"),("direct","no"),("report_type","3"),("report_type","4")]))
    if not t.startswith(b"station,valid,metar"): print(fn,t[:200],flush=True); time.sleep(300); continue
    open(fn+".part","wb").write(t); os.rename(fn+".part",fn); print(fn,t.count(b"\n"),flush=True); time.sleep(60)
print("DONE",flush=True)
