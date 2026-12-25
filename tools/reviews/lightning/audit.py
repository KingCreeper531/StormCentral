"""Every file really read for one open day: when was it uploaded (asked again from the store itself), against the moment it was used for?"""
import sys,os,threading,collections,datetime as dt,re
T=sys.argv[1]+"/storm-lightning"; sys.path.insert(0,T)
import look as L, grids_at as G, numpy as np
from concurrent.futures import ThreadPoolExecutor
day=sys.argv[2]; G.R.allowed([day]); log=[]; get0=G.get
def get(u,**k):
    if "params" not in k: log.append(u)
    return get0(u,**k)
G.get=get; L.G.get=get
P=G.Places(); worst=collections.defaultdict(list)
with ThreadPoolExecutor(8) as net:
    src={"chance":G.Chances(day,30),"s30":G.Strokes(day,30),"s5":G.Strokes(day,5)}|{p:L.Echo(day,p) for p in(L.RAIN,L.TEN,L.TWENTY)}
    for k in range(12):
        now=G.R.O.begins(day)+7200*k+300; truth=set()
        for e in(now,now+1800,now+3600):
            i=int(np.argmin(abs(src["s30"].t-e))); truth.add(f"{G.BUCKET}/{src['s30'].files[i][2]}")
        log.clear(); L.moment(P,day,k,src,net); used=[u for u in set(log) if u not in truth]
        import requests
        ses=requests.Session()
        for u,h in zip(used,net.map(lambda u:ses.head(u,timeout=60).headers.get("Last-Modified"),used)):
            up=dt.datetime.strptime(h,"%a, %d %b %Y %H:%M:%S GMT").replace(tzinfo=dt.timezone.utc).timestamp()
            m=re.search(r"_s(\d{13})",u); m2=re.search(r"(\d{8})[_-](\d{6})\.",u)
            made=dt.datetime.strptime(m[1],"%Y%j%H%M%S") if m else dt.datetime.strptime(m2[1]+m2[2],"%Y%m%d%H%M%S")
            made=made.replace(tzinfo=dt.timezone.utc).timestamp()
            kind="GLM" if "GLM" in u else "ABI" if "ABI" in u else re.search(r"CONUS/([^/]+)",u)[1][:28]
            worst[kind].append((up-now,made-now))
for k,v in worst.items():
    v=np.array(v); real=v[:,0]<86400
    print(f"{day} {k:30s} files {len(v):5d}  uploaded after now-30s: {int((v[real,0]>-30).sum())}, upload time lost (days later): {int((~real).sum())}  | newest made {v[:,1].max():.0f} s, newest upload {v[real,0].max() if real.any() else float('nan'):.0f} s from now")
