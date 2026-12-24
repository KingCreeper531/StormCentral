import sys; sys.path.insert(0,"."); from s3 import *; import mrms,gzip,numpy as np
f=np.frombuffer(gzip.open("../data/map_a_13800_comp.gz").read(),np.uint8); print("ours 03:50 cells with echo of 5 dBZ and more",int((f>0).sum())/1e6,"million of 24.5")
for t in ("2025-05-17T03:50","2026-01-25T14:06","2024-09-27T03:11","2026-12-16T12:40","2026-06-20T22:43","2026-10-08T04:01"):
    T=dt.datetime.fromisoformat(t); k=mrms.newest("MergedReflectivityQCComposite_00.50",T,slack=5); r=mrms.newest("MergedReflectivityComposite_00.50",T,slack=5); o=[]
    for x in (k,r):
        if x: v,*_=mrms.read(get(MR+"/"+x[0])); o.append(round(float((v>=5).sum())/1e6,2))
    print(t,"NOAA cleaned / not cleaned, million cells of 5 dBZ and more",o,flush=True)
