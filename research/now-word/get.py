import json,math,random,os,time,datetime as D,urllib.request as U,sys
S=[(p["sid"],f["geometry"]["coordinates"][1],f["geometry"]["coordinates"][0]) for f in json.load(open("../wind/net.json"))["features"] for p in[f["properties"]] if p["country"]=="US" and "HAS1MIN" in p["attributes"] and p["state"] not in("AK","HI")]
def km(a,b): return 111.2*math.hypot(a[1]-b[1],(a[2]-b[2])*math.cos(math.radians(a[1])))
r=random.Random(5); P=[]
for lo,hi in((0,10),(10,20),(20,30),(30,40)):
    q=sorted((a,b) for i,a in enumerate(S) for b in S[i+1:] if lo<=km(a,b)<hi); used={x for p in P for x in(p[0][0],p[1][0])}; c=0
    r.shuffle(q)
    for a,b in q:
        if a[0] in used or b[0] in used or c==10: continue
        used|={a[0],b[0]}; c+=1; P.append((a,b) if r.random()<.5 else (b,a))
json.dump([(a,b,round(km(a,b),1)) for a,b in P],open("pairs.json","w"))
os.makedirs("m",exist_ok=True); os.makedirs("g",exist_ok=True)
def get(u,f,ok,pause):
    if os.path.exists(f): return
    for i in range(6):
        try: b=U.urlopen(U.Request(u,headers={"User-Agent":"weather-page-test"}),timeout=150).read(); assert ok(b),b[:80]; open(f,"wb").write(b); break
        except Exception as e: print(f,repr(e)[:90],flush=True); time.sleep(120 if "iastate" in u else 30)
    time.sleep(pause)
if sys.argv[1]=="om":
    for y,m in((2026,1),(2026,7),(2026,4),(2026,10)):
        for a,b in P: get(f"https://historical-forecast-api.open-meteo.com/v1/forecast?latitude={a[1]:.4f}&longitude={a[2]:.4f}&hourly=weather_code,precipitation&start_date={y}-{m:02}-01&end_date={y}-{m:02}-30&timezone=GMT&timeformat=unixtime",f"g/{a[0]}-{m}.json",lambda b:b'"hourly"' in b,2)
else:
    for x in[s for p in P for s in p]: get(f"https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station={x[0]}&data=wxcodes&year1=2026&month1=1&day1=1&year2=2026&month2=10&day2=31&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&trace=empty&report_type=3&report_type=4",f"m/{x[0]}.csv",lambda b:b.count(b"\n")>1000,30)
print("DONE")
