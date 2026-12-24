"""For each airport radar moment: its own tops, NOAA's tops map at five times after the scan began (MRMS and the Level III one it carries)."""
import sys,json; sys.path.insert(0,"."); from s3 import *; import mrms,net,numpy as np
L=json.load(open("../data/list_tops.json")); out={}
for i,x in L.items():
    if not x["meta"]: continue
    b=get(L3+"/"+x["meta"]["net"]); d=net.read(b); out[i+"|net"]=d["lv"]; out[i+"|at"]=np.array([d["lat"],d["lon"],d["h"]]); T=dt.datetime.strptime(x["meta"]["time"],"%Y-%m-%dT%H:%M:%SZ"); box=[round(d["lat"]+1.2,2),round(d["lon"]-1.5,2),2.4,3.0]; out[i+"|box"]=np.array(box); n=0
    for lag in (2,4,6,8,10):
        f=mrms.newest("EchoTop_18_00.50",T+dt.timedelta(minutes=lag),slack=3)
        if f: v,la,lo,st=mrms.read(get(MR+"/"+f[0])); out[f"{i}|noaa{lag}"]=mrms.cut(v,la,lo,st,box).astype(np.float32); n+=1
    print(i,d["time"],"levels",np.bincount(d["lv"].ravel(),minlength=16)[1:].tolist(),"noaa",n,flush=True)
np.savez_compressed("../data/tops_noaa.npz",**out)
