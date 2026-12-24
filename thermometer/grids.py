"""Nearest grid cell per station the way Open-Meteo picks it: centre cell unless >100 m off or sea; else best height in 3x3."""
import sys;sys.path.insert(0,'code')
import json,numpy as np,urllib.request,eccodes as ec,os
from omfiles import OmFileReader
import fsspec
ST=json.load(open('data/stations.json')); IDS=sorted(ST)
la=np.array([ST[i]['lat'] for i in IDS]);lo=np.array([ST[i]['lon'] for i in IDS]);el=np.array([ST[i]['elev'] for i in IDS])
def rng(u,a,b): return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':f'bytes={a}-{b}'}),timeout=120).read()
def idxget(u,pat):
    L=urllib.request.urlopen(u+'.idx',timeout=60).read().decode().splitlines()
    for i,l in enumerate(L):
        if pat in l: return rng(u,int(l.split(':')[1]),int(L[i+1].split(':')[1])-1)
def latlon(b):
    h=ec.codes_new_from_message(b); r=[ec.codes_get_array(h,k) for k in('latitudes','longitudes','values')]; n=(ec.codes_get(h,'Nj' if ec.codes_get(h,'gridType')!='lambert' else 'Ny'),ec.codes_get(h,'Ni' if ec.codes_get(h,'gridType')!='lambert' else 'Nx')); print(ec.codes_get(h,'gridType'),n); ec.codes_release(h); return *r,n
def om(m):
    r=OmFileReader.from_fsspec(fsspec.filesystem('s3',anon=True),f'openmeteo/data/{m}/static/HSURF.om') if hasattr(OmFileReader,'from_fsspec') else None
    a=r[:]; print(m,a.shape,np.nanmin(a),np.nanmax(a)); return a
def pick(LA,LO,H,shape):
    LA=LA.reshape(shape);LO=((LO+180)%360-180).reshape(shape);H=H.reshape(shape)
    idx=[];h=[]
    sub=(LA>20)&(LA<55)&(LO>-130)&(LO<-60); J=np.flatnonzero(sub)
    from scipy.spatial import cKDTree
    f=lambda a,b:np.c_[np.cos(np.radians(a))*np.cos(np.radians(b)),np.cos(np.radians(a))*np.sin(np.radians(b)),np.sin(np.radians(a))]
    T=cKDTree(f(LA.ravel()[J],LO.ravel()[J])); d,k=T.query(f(la,lo)); print('max km',d.max()*6371)
    for s,c in enumerate(J[k]):
        y,x=divmod(c,shape[1]); hc=H[y,x]
        if hc>-900 and abs(hc-el[s])<=100: idx.append(c);h.append(hc);continue
        best=(1e9,c,hc)
        for yy in range(max(0,y-1),min(shape[0],y+2)):
            for xx in range(max(0,x-1),min(shape[1],x+2)):
                q=H[yy,xx]
                if q>-900 and abs(q-el[s])<best[0]: best=(abs(q-el[s]),yy*shape[1]+xx,q)
        idx.append(best[1]);h.append(best[2] if best[2]>-900 else el[s])
    return np.array(idx),np.array(h,float)
if __name__=='__main__':
    out={}
    b=idxget('https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.20260101/conus/hrrr.t12z.wrfsfcf01.grib2',':HGT:surface:'); A,O,V,n=latlon(b); out['hrrr']=pick(A,O,V,n)
    H=om('ncep_hrrr_conus'); print('HRRR om vs grib', np.nanmax(abs(np.where(H.reshape(n)>-900,H.reshape(n)-V.reshape(n),0))) if H.size==V.size else H.shape)
    G='https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.20260101/12/atmos/gfs.t12z.'
    A,O,V,n=latlon(idxget(G+'pgrb2.0p25.f024.grib2' if 0 else G+'pgrb2.0p25.f024',':HGT:surface:')); L=latlon(idxget(G+'pgrb2.0p25.f024',':LAND:surface:'))[2]; out['gfs']=pick(A,O,np.where(L>.5,V,-999),n); ga,go,gn=A,O,n
    A,O,V,n=latlon(idxget(G+'sfluxgrbf024.grib2',':HGT:surface:')); L=latlon(idxget(G+'sfluxgrbf024.grib2',':LAND:surface:'))[2]; out['sflux']=pick(A,O,np.where(L>.5,V,-999),n)
    b=idxget('https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.20260615/13/core/blend.t13z.core.f071.co.grib2',':TMP:2 m above ground:71 hour fcst:'); A,O,V,n=latlon(b); H=om('ncep_nbm_conus'); out['nbm']=pick(A,O,H.reshape(n),n)
    H=om('ecmwf_ifs025')  # south->north, -180..; grib is north->south from 180/-180
    A=np.repeat(np.linspace(-90,90,721),1440);O=np.tile(np.arange(1440)*.25-180,721); i,h=pick(A,O,H.reshape(721,1440),(721,1440)); y,x=np.divmod(i,1440); out['ec']=((720-y)*1440+x,h)
    for k,(i,h) in out.items(): print(k,'height diff abs mean/max',abs(h-el).mean().round(),abs(h-el).max().round())
    np.savez('data/grid.npz',**{k+'_i':v[0] for k,v in out.items()},**{k+'_h':v[1] for k,v in out.items()})
