import json,urllib.request as U,time,os
os.makedirs("ob",exist_ok=True)
from collections import defaultdict
M=defaultdict(list)
[M[f["properties"]["network"]].append(f["properties"]["sid"]) for f in json.load(open("net.json"))["features"] if f["properties"]["country"]=="US" and "HAS1MIN" in f["properties"]["attributes"] and f["properties"]["state"] not in("AK","HI")]
N=sorted(M)
J=[(f"https://mesonet.agron.iastate.edu/cgi-bin/request/daily.py?sts=2023-10-01&ets=2026-12-20&network={n}{''.join('&stations='+x for x in M[n])}&var=max_wind_gust_kts&var=max_wind_speed_kts&format=csv",f"ob/{n}.csv") for n in N]
for y in(2023,2024,2025,2026): J.append((f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py?accept=csv&sts={y}-01-01T00:00Z&ets={y+1}-01-01T00:00Z&limitps=yes&phenomena=WI&significance=Y&phenomena=HW&significance=W&phenomena=BZ&significance=W",f"ob/ww{y}.csv"))
for u,f in J:
    if os.path.exists(f): continue
    for k in range(6):
        try:
            b=U.urlopen(U.Request(u,headers={"User-Agent":"weather-page-test"}),timeout=300).read()
            if b.count(b"\n")<5: raise Exception(b[:200])
            open(f,"wb").write(b); print(f,len(b),flush=True); break
        except Exception as e: print(f,e,getattr(e,"read",lambda:b"")()[:200],flush=True); time.sleep(120)
    time.sleep(12)
print("ob done")
