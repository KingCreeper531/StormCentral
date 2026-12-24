import sys,os,re,gzip; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from s3 import *
import numpy as np,eccodes as ec
def read(b):
    """-> values (rows north to south), lat and lon of the first cell's middle, step"""
    g=ec.codes_new_from_message(gzip.decompress(b) if b[:2]==b"\x1f\x8b" else b); n=ec.codes_get(g,"Ni"),ec.codes_get(g,"Nj"); v=ec.codes_get_values(g).reshape(n[1],n[0]).astype(np.float32); la=ec.codes_get(g,"latitudeOfFirstGridPointInDegrees"); lo=ec.codes_get(g,"longitudeOfFirstGridPointInDegrees"); st=ec.codes_get(g,"iDirectionIncrementInDegrees"); ec.codes_release(g)
    return v,la,(lo+180)%360-180,st
def newest(prod,T,dom="CONUS",slack=12):
    """the file whose own time is nearest to T"""
    c=[]
    for t in {T.strftime("%Y%m%d-%H"),(T-dt.timedelta(minutes=slack)).strftime("%Y%m%d-%H"),(T+dt.timedelta(minutes=slack)).strftime("%Y%m%d-%H")}: c+=ls(MR,f"{dom}/{prod}/{t[:8]}/MRMS_{prod}_{t}")
    f=lambda k:dt.datetime.strptime(re.search(r"_(\d{8}-\d{6})\.",k).group(1),"%Y%m%d-%H%M%S")
    c=[(abs((f(k)-T).total_seconds()),k,z) for k,m,z in c]; 
    if not c: return None
    c=min(c); return (c[1],c[2]) if c[0]<=slack*60 else None
def cut(v,la,lo,st,box,pad=0.):
    n,w,h,wd=box; y0=int(round((la-(n+pad))/st+.5)); x0=int(round((w-pad-lo)/st+.5)); return v[y0:y0+int(round((h+2*pad)/st)),x0:x0+int(round((wd+2*pad)/st))]
