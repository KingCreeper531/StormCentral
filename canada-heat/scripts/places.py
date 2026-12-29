"""The places of RULES.md: Environment Canada's hourly stations with an airport 3 to 20 km away. usage: places.py (reads ecc.json and iem.json, the two station lists)"""
import json
P=json.load(open('pairs.json')); out={}
for name,prov,tc,cid,lat,lon,h,near in P:
    n=[x for x in near if x[0]>=3]
    if not n or lat>=55: continue
    k=(round(lat,2),round(lon,2))           # one entry per place, the newest identifier
    if k in out and out[k]['id']>cid: continue
    out[k]=dict(id=cid,name=name,prov=prov,tc=tc,lat=lat,lon=lon,elev=h,near=[dict(km=x[0],icao=x[1],name=x[2],higher=x[3]) for x in n])
L=sorted(out.values(),key=lambda p:(p['prov'],p['name']))
json.dump(L,open('places.json','w'),indent=0,ensure_ascii=False)
for p in L: print(p['prov'],p['id'],p['tc'],p['name'],[(x['km'],x['icao'],x['higher']) for x in p['near']])
print(len(L),len({x['icao'] for p in L for x in p['near']}))
