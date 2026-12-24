"""T, wind, gust for local 'today' as the app has them at 11, 17 and 23 UTC: past hours from each hour's newest run (f01), later ones from the newest run out"""
import sys;sys.path.insert(0,'code')
import json,numpy as np,urllib.request,os,time,re,datetime as dt,eccodes as ec,concurrent.futures as cf
from tdays import FIT,TEST
G=dict(np.load('data/grid.npz'))
def get(u,h={}):
    for k in range(6):
        try:return urllib.request.urlopen(urllib.request.Request(u,headers=h),timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code in(403,404):return None
            err=e
        except Exception as e:err=e
        time.sleep(1.5**k)
    return None
P={'h':[('t',r':TMP:2 m above'),('u',r':UGRD:10 m above'),('v',r':VGRD:10 m above'),('g',r':GUST:surface')],'n':[('t',r':TMP:2 m above ground:\d+ hour fcst:\s*$'),('u',r':WIND:10 m above ground:\d+ hour fcst:\s*$'),('g',r':GUST:10 m above ground:\d+ hour fcst:\s*$')]}
def field(m,r,f):
    u=f'https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{r:%Y%m%d}/conus/hrrr.t{r:%H}z.wrfsfcf{f:02d}.grib2' if m=='h' else f'https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.{r:%Y%m%d}/{r:%H}/core/blend.t{r:%H}z.core.f{f:03d}.co.grib2'
    x=get(u+'.idx');o={}
    if not x:return o
    L=x.decode().splitlines()
    for v,p in P[m]:
        for k,l in enumerate(L):
            if re.search(p,l):
                a=int(l.split(':')[1]);e=next((int(q.split(':')[1]) for q in L[k+1:] if int(q.split(':')[1])>a),None);o[v]=get(u,{'Range':f'bytes={a}-{e-1 if e else ""}'});break
    return o
def dec(b,i):
    q=ec.codes_new_from_message(b);n=ec.codes_get(q,'Nx')
    if ec.codes_get(q,'alternativeRowScanning'):y,x=np.divmod(i,n);i=y*n+np.where(y%2==1,n-1-x,x)
    v=ec.codes_get_array(q,'values')[i].astype('f4');ec.codes_release(q);return np.where(abs(v)>9000,np.nan,v)
H=lambda n:dt.timedelta(hours=n)
def jobs(d):
    B=dt.datetime(d.year,d.month,d.day);J={}
    # past hours 04Z..23Z: run one hour before, f01
    for h in range(4,24):
        for m in'hn':J[m,B+H(h-1),1]=1
    for T in(11,17,23):
        n=B+H(T-1);h=B+H(T-2)
        for v in range(T+1,33):# up to 08Z next day
            J['n',n,int((B+H(v)-n).total_seconds()//3600)]=1
            f=int((B+H(v)-h).total_seconds()//3600)
            if f<=18:J['h',h,f]=1
            else:
                r=B+H((T-2)//6*6);J['h',r,int((B+H(v)-r).total_seconds()//3600)]=1
    return list(J)
def one(d):
    f=f'data/today/{d}.npz'
    if os.path.exists(f):return
    J=jobs(d);out={}
    with cf.ThreadPoolExecutor(12) as ex:
        for (m,r,ld),o in zip(J,ex.map(lambda j:field(*j),J)):
            g=G['hrrr_i' if m=='h' else 'nbm_i']
            for v,b in o.items():
                if b:out[f'{m}|{r:%Y%m%d%H}|{ld}|{v}']=dec(b,g)
    np.savez_compressed(f[:-4]+'.tmp.npz',**out);os.rename(f[:-4]+'.tmp.npz',f);return d,len(J),len(out)
if __name__=='__main__':
    os.makedirs('data/today',exist_ok=True)
    with cf.ProcessPoolExecutor(4) as ex:
        for x in ex.map(one,FIT+TEST):
            if x:print(*x,flush=True)
