"""the grid cell nearest to every place (what Open-Meteo gives with elevation=nan), its height, and its bare temperatures on the valley days"""
import sys;sys.path.insert(0,'code')
import numpy as np,os,eccodes as ec,concurrent.futures as cf,re,time
import vxfc;from vxfc import get,FS
from vdays import FIT,TEST
def cells():
    import grids;from vfit import la,lo,el,NH
    b=grids.idxget('https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.20260615/13/core/blend.t13z.core.f071.co.grib2',':TMP:2 m above ground:71 hour fcst:');A,O,V,n=grids.latlon(b);H=grids.om('ncep_nbm_conus').reshape(-1)
    grids.la,grids.lo=la,lo;grids.el=np.full(len(la),0.)
    from scipy.spatial import cKDTree
    f=lambda a,b:np.c_[np.cos(np.radians(a))*np.cos(np.radians(b)),np.cos(np.radians(a))*np.sin(np.radians(b)),np.sin(np.radians(a))]
    d,k=cKDTree(f(A,O)).query(f(la,lo));h=H[k];old=np.r_[np.load('data/dense/grid.npz')['ni'],np.load('data/valley/xgrid.npz')['ni']]
    np.savez('data/valley/near.npz',ni=k,nh=h);print('other cell',(k!=old).sum(),'of',len(k),'airports',(k!=old)[:1000][:0],'height undefined',(h<-900).sum(),'max km',d.max()*6371)
def one(d):
    f=f'data/valley/near/{d:%Y%m%d}.npz'
    if os.path.exists(f):return
    NI=np.load('data/valley/near.npz')['ni'];o=np.full((len(FS),len(NI)),np.nan,'f4')
    def job(x):
        u=f'https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.{d:%Y%m%d}/13/core/blend.t13z.core.f{x:03d}.co.grib2';b=get(u+'.idx')
        if not b:return None
        L=b.decode().splitlines()
        for i,l in enumerate(L):
            if re.search(rf':TMP:2 m above ground:{x} hour fcst:\s*$',l):
                a=int(l.split(':')[1]);e=int(L[i+1].split(':')[1])-1 if i+1<len(L) else '';return x,get(u,{'Range':f'bytes={a}-{e}'})
    with cf.ThreadPoolExecutor(12) as ex:M=[m for m in ex.map(job,FS) if m and m[1]]
    for x,m in M:
        h=ec.codes_new_from_message(m);ec.codes_set(h,'missingValue',9999.);a=ec.codes_get_array(h,'values');i=NI
        if ec.codes_get(h,'alternativeRowScanning'):n=ec.codes_get(h,'Nx');y,z=np.divmod(i,n);i=y*n+np.where(y%2==1,n-1-z,z)
        ec.codes_release(h);q=a[i];o[FS.index(x)]=np.where(q==9999,np.nan,q)
    np.savez_compressed(f[:-4]+'.tmp.npz',v=o);os.rename(f[:-4]+'.tmp.npz',f);return f'{d} {len(M)} nan {np.isnan(o).mean():.3f}'
if __name__=='__main__':
    os.makedirs('data/valley/near',exist_ok=True);cells()
    with cf.ProcessPoolExecutor(3) as ex:
        for r in ex.map(one,TEST):
            if r:print(r,flush=True)
