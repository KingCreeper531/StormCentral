"""NOAA's strongest echo and top maps as they were in the store at one moment: 45 s after the airport radar's volume began (the time its map fits best). A file is there about 66 s after its own time (stick). -> ../data/noaalive.npz"""
import sys,json,re,os; sys.path.insert(0,"."); from s3 import *; import mrms,numpy as np
from concurrent.futures import ThreadPoolExecutor
L=json.load(open("../data/list_tops2.json")); B=json.load(open("../data/tops_box2.json")); f=lambda k:dt.datetime.strptime(re.search(r"_(\d{8}-\d{6})\.",k).group(1),"%Y%m%d-%H%M%S")
def one(i):
    T=dt.datetime.strptime(L[i]["meta"]["time"],"%Y-%m-%dT%H:%M:%SZ"); X=T+dt.timedelta(seconds=45-66); r={}
    for n,p in(("noaalive","MergedReflectivityQCComposite_00.50"),("L3live","LVL3_HREET_00.50")):
        c=[k for t in {X.strftime("%Y%m%d-%H"),(X-dt.timedelta(minutes=15)).strftime("%Y%m%d-%H")} for k,m,z in ls(MR,f"CONUS/{p}/{t[:8]}/MRMS_{p}_{t}")]; c=[k for k in c if f(k)<=X]
        if c: k=max(c,key=f); v,a,o,st=mrms.read(get(MR+"/"+k)); r[f"{i}|{n}"]=mrms.cut(v,a,o,st,B[i]).astype(np.float32); r[f"{i}|{n}_age"]=np.array((X-f(k)).total_seconds()+66)
    return i,r
O={}
with ThreadPoolExecutor(3) as ex:
    for i,r in ex.map(one,list(L)): O.update(r)
np.savez_compressed("../data/noaalive.npz",**O); a=[float(O[k]) for k in O if k.endswith("noaalive_age")]; print(len(L),"moments,",len(a),"maps, age when shown (s) middle",np.median(a),"most",max(a))
