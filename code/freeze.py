"""Height of the 0 degree level above the sea (HRRR, the run the map itself uses) for learning moments -> raw/<id>/zero.npy on HRRR's grid"""
import sys,json,os; sys.path.insert(0,"code"); from net import *; import numpy as np; from concurrent.futures import ThreadPoolExecutor
def one(i):
    o=f"raw/{i}/hrrr_zero2"
    if os.path.exists(o) and os.path.getsize(o)>10000: return
    L=json.load(open(f"raw/{i}/list.json"))["hrrr"]; run=dt.datetime.strptime(L["run"],"%Y-%m-%d %H:%M:%S"); T=dt.datetime.strptime(i.lstrip("s"),"%y%m%d-%H%M"); fh=max(1,round((T-run).total_seconds()/3600)); u=HR+f"/hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsfcf{fh:02d}.grib2"
    I=[x.split(":") for x in get(u+".idx").decode().split("\n") if x]; k=next(k for k,x in enumerate(I) if x[3]=="HGT" and x[4]=="highest tropospheric freezing level"); keep(o,get(u,{"Range":f"bytes={I[k][1]}-{int(I[k+1][1])-1}"}),10000); return I[k][3:6]
def safe(i):
    for k in range(3):
        try: return one(i)
        except Exception as e: err=repr(e)[:150]; time.sleep(3)
    print(i,"no freezing level:",err); return None
with ThreadPoolExecutor(6) as ex: R=list(ex.map(safe,open(sys.argv[1]).read().split()))
print(len(R),[r for r in R if r][:2])
