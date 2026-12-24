"""per issue day (about 14Z): 24-h snow for the windows 06Z-06Z (leads 1, 2) and 12Z-12Z (leads 1, 2) at all places"""
import sys;sys.path.insert(0,'code')
import re,os,numpy as np,datetime as dt,concurrent.futures as cf
from tfetch import get,dec
from scli import days
Z=np.load('data/snow/sites.npz');G={k:Z[k] for k in'hng'}
def msgs(u,pats):
    x=get(u+'.idx');o={}
    if not x:return o
    L=x.decode().splitlines();s=[int(l.split(':')[1]) for l in L]
    for v,p in pats.items():
        for k,l in enumerate(L):
            if re.search(p,l):
                e=next((q for q in s[k+1:] if q>s[k]),None);o[v]=get(u,{'Range':f'bytes={s[k]}-{e-1 if e else ""}'});break
    return o
def job(j):
    m,f,d=j;D=f'{d:%Y%m%d}'
    if m=='n':
        w=f'ASNOW:surface:{f-24}-{f} hour acc';P={f'p{q}':w+rf'@.*:{q}% level' for q in(5,10,25,50,75,90,95)};P['m']=w+r' fcst:\s*$'
        for n,t in((.1,'0.00254'),(1,'0.0254'),(4,'0.1016'),(6,'0.1524')):P[f'c{n}']=w+rf' fcst:prob >{re.escape(t)}:'
        return m,f,msgs(f'https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.{D}/13/core/blend.t13z.core.f{f:03d}.co.grib2',P)
    if m=='h':
        q=rf'0-{f} hour' if f%24 else rf'0-{f//24} day'
        return m,f,msgs(f'https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{D}/conus/hrrr.t12z.wrfsfcf{f:02d}.grib2',{'w':f'WEASD:surface:{q} acc','a':f'ASNOW:surface:{q} acc'})
    q=rf'0-{f} hour' if f%24 else rf'0-{f//24} day'
    return m,f,msgs(f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{D}/06/atmos/gfs.t06z.pgrb2.0p25.f{f:03d}',{'p':f'APCP:surface:{q} acc','f':'CPOFP:surface'})
def one(d):
    F=f'data/snow/fc/{d}.npz'
    if os.path.exists(F):return
    J=[('n',f,d) for f in(41,65,47,71)]+[('h',f,d) for f in(18,24,42,48)]+[('g',f,d) for f in range(54,79,3)];o={}
    with cf.ThreadPoolExecutor(17) as ex:
        for m,f,r in ex.map(job,J):
            for v,b in r.items():
                if b:o[f'{m}{f}{v}']=dec(b,G[m]).astype('f4')
    np.savez_compressed(F[:-4]+'.tmp.npz',**o);os.rename(F[:-4]+'.tmp.npz',F);return d,len(o)
if __name__=='__main__':
    os.makedirs('data/snow/fc',exist_ok=True);L=[d for d in days() if d<dt.date(2026,12,23)]
    with cf.ProcessPoolExecutor(4) as ex:
        for x in ex.map(one,L):
            if x:print(*x,flush=True)
