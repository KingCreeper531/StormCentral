import sys,json; sys.path.insert(0,"."); from s3 import *; import mrms,numpy as np
L=json.load(open("../data/list_tops.json")); Z=dict(np.load("../data/tops_noaa.npz"))
from concurrent.futures import ThreadPoolExecutor
def one(i):
    T=dt.datetime.strptime(L[i]["meta"]["time"],"%Y-%m-%dT%H:%M:%SZ"); r=[]
    for lag in (2,6,10):
        f=mrms.newest("LVL3_HREET_00.50",T+dt.timedelta(minutes=lag),slack=4)
        if f: r.append((lag,get(MR+"/"+f[0])))
    return i,r
with ThreadPoolExecutor(3) as ex:
    for i,r in ex.map(one,[i for i,x in L.items() if x["meta"]]):
        for lag,b in r: v,la,lo,st=mrms.read(b); Z[f"{i}|noaaL3{lag}"]=mrms.cut(v,la,lo,st,list(Z[i+"|box"])).astype(np.float32)
        print(i,len(r),float(Z[f"{i}|noaaL36"].max()) if f"{i}|noaaL36" in Z else None,flush=True)
np.savez_compressed("../data/tops_noaa.npz",**Z)
