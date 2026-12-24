"""Strongest echo: the airport radar's own (NCR, 1 km squares, steps of 5 dBZ) and NOAA's composite at the tops moments. -> ../data/comp_noaa.npz"""
import sys,json; sys.path.insert(0,"."); from s3 import *; import mrms,net,numpy as np
from concurrent.futures import ThreadPoolExecutor
L=json.load(open("../data/list_tops.json")); Z=dict(np.load("../data/tops_noaa.npz")); O={}
def one(i):
    T=dt.datetime.strptime(L[i]["meta"]["time"],"%Y-%m-%dT%H:%M:%SZ"); r=[]
    c=[(abs((dt.datetime.strptime(k[-19:],"%Y_%m_%d_%H_%M_%S")-T).total_seconds()),k) for h in {T-dt.timedelta(minutes=5),T+dt.timedelta(minutes=5)} for k,m,z in ls(L3,f"{i[:3]}_NCR_{h:%Y_%m_%d_%H}")]
    d=net.read(get(L3+"/"+min(c)[1])) if c and min(c)[0]<150 else None
    for q in ("MergedReflectivityQCComposite_00.50",):
        for lag in (2,6):
            f=mrms.newest(q,T+dt.timedelta(minutes=lag),slack=3)
            if f: r.append((lag,get(MR+"/"+f[0])))
    return i,d,r,min(c)[0] if c else None
with ThreadPoolExecutor(3) as ex:
    for i,d,r,off in ex.map(one,[i for i,x in L.items() if x["meta"]]):
        if d is None: print(i,"no NCR",off); continue
        O[i+"|ncr"]=d["lv"]; O[i+"|thr"]=np.array(d["thr"]); O[i+"|grid"]=np.array(d["at"])
        for lag,b in r: v,la,lo,st=mrms.read(b); O[f"{i}|noaa{lag}"]=mrms.cut(v,la,lo,st,list(Z[i+"|box"])).astype(np.float32)
        print(i,off,d["lv"].shape,d["at"],[f"{t>>8:x}:{t&255}" for t in d["thr"]],len(r),flush=True)
np.savez_compressed("../data/comp_noaa.npz",**O)
