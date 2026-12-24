import csv,time,urllib.request,collections,os
nets=collections.defaultdict(list)
import json
ST={}
for r in csv.DictReader(open("stations.csv")): ST[r["id"]]=r
if not os.path.exists("obs/states.json"):
    m={}
    for s in "AL AR AZ CA CO CT DE FL GA IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC ND NE NH NJ NM NV NY OH OK OR PA RI SC SD TN TX UT VA VT WA WI WV WY DC".split():
        try: d=json.load(urllib.request.urlopen(f"https://mesonet.agron.iastate.edu/geojson/network/{s}_ASOS.geojson",timeout=60))
        except Exception as e: print(s,e); continue
        for f in d["features"]: m.setdefault(f["id"] if "id" in f else f["properties"]["sid"],s)
        time.sleep(.3)
    json.dump(m,open("obs/states.json","w"))
m=json.load(open("obs/states.json")); print("unknown",[i for i in ST if i not in m])
for i in ST:
    if i in m: nets[m[i]].append(i)
out=open("obs/daily.csv","w"); first=True
for s,ids in nets.items():
    for y,a,b in((2024,"12-02","12-31"),(2025,"01-01","12-31"),(2026,"01-01","12-23")):
        u=f"https://mesonet.agron.iastate.edu/cgi-bin/request/daily.py?network={s}_ASOS&stations={','.join(ids)}&year1={y}&month1={a[:2]}&day1={a[3:]}&year2={y}&month2={b[:2]}&day2={b[3:]}&format=csv"
        for a in range(6):
            try: t=urllib.request.urlopen(u,timeout=200).read().decode(); break
            except Exception as e: print(s,y,e,flush=True); time.sleep(20*(a+1))
        t=t.strip().split("\n"); out.write("\n".join(t if first else t[1:])+"\n"); first=False; time.sleep(3)
    print(s,len(ids),flush=True)
