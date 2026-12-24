"""NOAA's strongest echo 4, 8 and 10 minutes on, to give it its best time when looking back. -> adds to ../data/noaalive.npz"""
import sys,json; sys.path.insert(0,"."); from s3 import *; import mrms,numpy as np
from concurrent.futures import ThreadPoolExecutor
L=json.load(open("../data/list_tops2.json")); B=json.load(open("../data/tops_box2.json")); O=dict(np.load("../data/noaalive.npz"))
def one(i):
    T=dt.datetime.strptime(L[i]["meta"]["time"],"%Y-%m-%dT%H:%M:%SZ"); r={}
    for lag in(4,8,10):
        f=mrms.newest("MergedReflectivityQCComposite_00.50",T+dt.timedelta(minutes=lag),slack=3)
        if f: v,a,o,st=mrms.read(get(MR+"/"+f[0])); r[f"{i}|noaa{lag}"]=mrms.cut(v,a,o,st,B[i]).astype(np.float32)
    return r
with ThreadPoolExecutor(4) as ex:
    for r in ex.map(one,list(L)): O.update(r)
np.savez_compressed("../data/noaalive.npz",**O)
