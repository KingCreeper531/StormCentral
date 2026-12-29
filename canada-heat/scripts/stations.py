import json,urllib.request as U,time,os
def g(u):
    return json.loads(U.urlopen(U.Request(u,headers={"User-Agent":"weather-page-test"}),timeout=90).read())
out=[];off=0
while True:
    d=g(f"https://api.weather.gc.ca/collections/climate-stations/items?f=json&limit=1000&offset={off}&HAS_HOURLY_DATA=Y")
    out+=[(f["properties"],f["geometry"]["coordinates"]) for f in d["features"]]
    print(off,len(d["features"]),d.get("numberMatched"),flush=True)
    off+=1000
    if len(d["features"])<1000: break
    time.sleep(2)
json.dump(out,open("ecc.json","w"))
air={}
for p in "BC AB SK MB ON QC NB NS PE".split():
    for t in range(4):
        try: d=g(f"https://mesonet.agron.iastate.edu/geojson/network/CA_{p}_ASOS.geojson"); break
        except Exception as e: print(p,e,flush=True); time.sleep(60)
    air[p]=[(f["id"],f["properties"],f["geometry"]["coordinates"]) for f in d["features"]]; print(p,len(air[p]),flush=True); time.sleep(8)
json.dump(air,open("iem.json","w"))
