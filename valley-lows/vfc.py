"""Blend 13Z for the valley days at all airports (and any extra stations in data/valley/extra.json): t, wind every 3 h, 6 h chance; tomorrow and day 3. Bare grid values."""
import sys;sys.path.insert(0,'code')
import json,numpy as np,os,time,re,urllib.request,concurrent.futures as cf,eccodes as ec
from vdays import FIT,TEST
D=json.load(open('data/dense/st.json'));ids=sorted(D);NI=np.load('data/dense/grid.npz')['ni']
FS=[f for f in range(14,45) if (13+f)%3==0]+[f for f in range(62,93) if (13+f)%3==0];PS=[f for f in FS if (13+f)%6==0]
def get(u,h={}):
    for k in range(7):
        try:return urllib.request.urlopen(urllib.request.Request(u,headers=h),timeout=90).read()
        except urllib.error.HTTPError as e:
            if e.code in(403,404):return None
            time.sleep(1.5**k)
        except Exception:time.sleep(1.5**k)
def one(d):
    f=f'data/valley/fc/{d:%Y%m%d}.npz'
    if os.path.exists(f):return
    t0=time.time();o=np.full((3,len(FS),len(ids)),np.nan,'f4')
    def job(x):
        u=f'https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.{d:%Y%m%d}/13/core/blend.t13z.core.f{x:03d}.co.grib2';b=get(u+'.idx');R=[]
        if not b:return []
        L=b.decode().splitlines();P=[(0,rf':TMP:2 m above ground:{x} hour fcst:\s*$'),(1,rf':WIND:10 m above ground:{x} hour fcst:\s*$')]
        if x in PS:P.append((2,rf':APCP:surface:{x-6}-{x} hour acc fcst:prob >0.254'))
        for v,p in P:
            for i,l in enumerate(L):
                if re.search(p,l):
                    a=int(l.split(':')[1]);e=int(L[i+1].split(':')[1])-1 if i+1<len(L) else '';m=get(u,{'Range':f'bytes={a}-{e}'})
                    if m:R.append((v,x,m))
                    break
        return R
    with cf.ThreadPoolExecutor(12) as ex:M=[m for r in ex.map(job,FS) for m in r]
    for v,x,m in M:
        h=ec.codes_new_from_message(m);ec.codes_set(h,'missingValue',9999.);a=ec.codes_get_array(h,'values');i=NI
        if ec.codes_get(h,'alternativeRowScanning'):n=ec.codes_get(h,'Nx');y,z=np.divmod(i,n);i=y*n+np.where(y%2==1,n-1-z,z)
        ec.codes_release(h);q=a[i];o[v,FS.index(x)]=np.where(q==9999,np.nan,q)
    np.savez_compressed(f[:-4]+'.tmp.npz',v=o);os.rename(f[:-4]+'.tmp.npz',f);return f'{d} {len(M)} {time.time()-t0:.0f}s nan {np.isnan(o[0]).mean():.2f} {np.isnan(o[2]).mean():.2f}'
if __name__=='__main__':
    os.makedirs('data/valley/fc',exist_ok=True)
    with cf.ProcessPoolExecutor(4) as ex:
        for r in ex.map(one,FIT+TEST):
            if r:print(r,flush=True)
