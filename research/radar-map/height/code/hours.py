"""which hour is busiest: Level II list for all CONUS radars. python3 hours.py 2025-05-16 -> ../data/l2_<day>.json"""
import sys,json; sys.path.insert(0,"."); from s3 import *
from concurrent.futures import ThreadPoolExecutor
S=[s[0] for s in json.load(open("../../stick/radars.json"))]
for day in sys.argv[1:]:
    d=dt.datetime.strptime(day,"%Y-%m-%d")
    def one(s): return s,[(k.split("/")[-1],z) for k,m,z in ls(L2,f"{d:%Y/%m/%d}/{s}/",all=True) if not k.endswith("_MDM")]
    with ThreadPoolExecutor(8) as ex: r=dict(ex.map(one,S))
    json.dump(r,open(f"../data/l2_{day}.json","w")); h={}
    for v in r.values():
        for k,z in v: a=h.setdefault(k[13:15],[0,0]); a[0]+=1; a[1]+=z
    print(day,"radars",sum(1 for v in r.values() if v),{k:(v[0],round(v[1]/1e9,1)) for k,v in sorted(h.items())})
