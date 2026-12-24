"""NOAA's hour maximum of hail size, rotation and strongest echo for each case, cut to the box (with 0.1 deg around it). -> ../data/noaa_cases.npz"""
import sys,json; sys.path.insert(0,"."); from s3 import *; import mrms,numpy as np
C=json.load(open("../data/cases.json")); out={}
for c in C:
    T=dt.datetime.strptime(c["hour"],"%Y-%m-%dT%H:00Z")+dt.timedelta(minutes=61)
    for p in ("MESH_Max_60min_00.50","RotationTrack60min_00.50","RotationTrackML60min_00.50","CREF_1HR_MAX_00.50"):
        f=mrms.newest(p,T,slack=6)
        if not f: print(c["id"],p,"none"); continue
        v,la,lo,st=mrms.read(get(MR+"/"+f[0])); out[c["id"]+"|"+p.split("_00")[0]]=mrms.cut(v,la,lo,st,c["box"],.1).astype(np.float32)
    print(c["id"],f[0][-24:],{k.split("|")[1]:(v.shape,float(v.max())) for k,v in out.items() if k.startswith(c["id"])},flush=True)
np.savez_compressed("../data/noaa_cases.npz",**out)
