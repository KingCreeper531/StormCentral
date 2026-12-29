import json,math,os,time,urllib.request as U,sys
P=[p[:2] for p in json.load(open('pairs.json'))]
os.makedirs("m",exist_ok=True); os.makedirs("g",exist_ok=True)
def get(u,f,ok,pause):
    if os.path.exists(f): return
    for i in range(6):
        try: b=U.urlopen(U.Request(u,headers={"User-Agent":"weather-page-test"}),timeout=150).read(); assert ok(b),b[:80]; open(f,"wb").write(b); break
        except Exception as e: print(f,repr(e)[:90],flush=True); time.sleep(120 if "iastate" in u else 30)
    time.sleep(pause)
if sys.argv[1]=="om":
    have={l.strip() for l in open("done.txt")}
    for y,m in((2022,7),(2022,4),(2022,10)):
        for a,b in [p for p in P if p[0][0] in have]: get(f"https://historical-forecast-api.open-meteo.com/v1/forecast?latitude={a[1]:.4f}&longitude={a[2]:.4f}&hourly=weather_code,precipitation,cloud_cover,temperature_2m&start_date={y}-{m:02}-01&end_date={y}-{m:02}-30&timezone=GMT&timeformat=unixtime",f"g/{a[0]}-{m}.json",lambda b:b'"hourly"' in b,2)
else:
    for x in[s for p in P for s in p]: get(f"https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station={x[0]}&data=wxcodes&year1=2022&month1=1&day1=1&year2=2022&month2=10&day2=31&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&trace=empty&report_type=3&report_type=4",f"m/{x[0]}.csv",lambda b:b.count(b"\n")>1000,30)
print("DONE")
