"""Moments with storms near an airport radar in 2021 and 2022, when those still sent their own storm tops (NET). Picked from hail and wind reports only."""
import sys,csv,io,json,random,math; sys.path.insert(0,"."); from s3 import *
import numpy as np
T="ADW ATL BNA BOS BWI CLT CMH CVG DAL DAY DEN DFW EWR FLL HOU IAD IAH ICH IDS IND JFK LAS LVE MCI MCO MDW MEM MIA MKE MSP MSY OKC ORD PBI PHL PHX PIT RDU SDF SLC STL TPA".split()
sites={}
for s in T:
    a=ls(L3,f"{s}_NCR_2022_06_01") or ls(L3,f"{s}_NCR_2021_07_15")
    if not a: print("no",s); continue
    b=get(L3+"/"+a[0][0]); i=b.index(b"\r\r\n",20)+3; import struct; la,lo=struct.unpack(">ii",b[i+20:i+28]); sites[s]=(la/1000,lo/1000)
json.dump(sites,open("../data/tdwr.json","w")); print(len(sites))
R=[]
for y in (2021,2022):
    for m in range(4,10):
        u=f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/lsr.py?sts={y}-{m:02d}-01T00:00Z&ets={y}-{m+1:02d}-01T00:00Z&fmt=csv"; n=0
        for x in csv.DictReader(io.StringIO(get(u,100).decode("utf8","replace"))):
            if x["TYPETEXT"] in("HAIL","TSTM WND GST","TSTM WND DMG"):
                try: R.append((x["VALID"],float(x["LAT"]),float(x["LON"]),x["TYPETEXT"])); n+=1
                except ValueError: pass
        print(y,m,n,flush=True); time.sleep(1)
import collections; by=collections.Counter()
for v,la,lo,t in R:
    for s,(a,o) in sites.items():
        if math.hypot((la-a)*111,(lo-o)*111*math.cos(math.radians(a)))<60: by[(s,v[:10])]+=1
c=[k for k,n in by.items() if n>=3]; random.seed(7); random.shuffle(c); got=[]; used=collections.Counter(); print("candidates",len(c))
for s,h in c:
    d=h[:8]
    if used[s]>=2 or any(abs((dt.datetime.strptime(d,"%Y%m%d")-dt.datetime.strptime(g["h"][:8],"%Y%m%d")).days)<1 for g in got): continue
    got.append(dict(s=s,h=h)); used[s]+=1
    if len(got)==44: break
for i,g in enumerate(got): g["set"]="practice" if i%2==0 else "exam"
json.dump(got,open("../data/topcases.json","w")); print(len(got),[g["s"]+g["h"] for g in got])
