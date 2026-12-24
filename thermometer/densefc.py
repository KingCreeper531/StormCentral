"""HRRR and Blend temperatures (runs an hour before the issue time, f1..f8) at all airports; own height correction"""
import sys;sys.path.insert(0,'code')
import json,numpy as np,urllib.request,os,time,datetime as dt,eccodes as ec,concurrent.futures as cf
import grids
D=json.load(open('data/dense/st.json'));ids=sorted(D)
grids.la=np.array([D[i]['lat'] for i in ids]);grids.lo=np.array([D[i]['lon'] for i in ids]);grids.el=el=np.array([D[i]['elev'] for i in ids],float)
from dates import cases,runs
def prep():
    if os.path.exists('data/dense/grid.npz'):return
    b=grids.idxget('https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.20260101/conus/hrrr.t12z.wrfsfcf01.grib2',':HGT:surface:');A,O,V,n=grids.latlon(b);h=grids.pick(A,O,V,n)
    b=grids.idxget('https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.20260615/13/core/blend.t13z.core.f071.co.grib2',':TMP:2 m above ground:71 hour fcst:');A,O,V,n=grids.latlon(b);q=grids.pick(A,O,grids.om('ncep_nbm_conus').reshape(n),n)
    np.savez('data/dense/grid.npz',hi=h[0],hh=h[1],ni=q[0],nh=q[1])
def msg(u,pat):
    for k in range(6):
        try:return grids.idxget(u,pat)
        except Exception as e:err=e;time.sleep(1.5**k)
    raise err
def one(c):
    d,h,s=c;W=dt.datetime(d.year,d.month,d.day,h,30);f=f'data/dense/fc/{W:%Y%m%d%H}.npz'
    if os.path.exists(f):return
    G=np.load('data/dense/grid.npz');r=runs(d,h)['nbm'];o=np.full((2,8,len(ids)),np.nan,'f4');J=[]
    for l in range(1,9):
        J.append((0,l,f'https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{r:%Y%m%d}/conus/hrrr.t{r:%H}z.wrfsfcf{l:02d}.grib2',':TMP:2 m above',G['hi'],G['hh']));J.append((1,l,f'https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.{r:%Y%m%d}/{r:%H}/core/blend.t{r:%H}z.core.f{l:03d}.co.grib2',f':TMP:2 m above ground:{l} hour fcst:',G['ni'],G['nh']))
    with cf.ThreadPoolExecutor(8) as ex:B=list(ex.map(lambda j:msg(j[2],j[3]),J))
    for (k,l,u,p,i,hh),b in zip(J,B):
        q=ec.codes_new_from_message(b);v=ec.codes_get_array(q,'values')
        if ec.codes_get(q,'alternativeRowScanning'):n=ec.codes_get(q,'Nx');y,x=np.divmod(i,n);i=y*n+np.where(y%2==1,n-1-x,x)
        t=v[i];t=np.where((t<200)|(t>340),np.nan,t);ec.codes_release(q);o[k,l-1]=(t-273.15+.0065*(hh-el))*1.8+32
    np.savez_compressed(f[:-4]+'.tmp.npz',v=o);os.rename(f[:-4]+'.tmp.npz',f);return str(W)
if __name__=='__main__':
    prep()
    with cf.ProcessPoolExecutor(4) as ex:
        for x in ex.map(one,cases()):
            if x:print(x,flush=True)
