# ICON-EU through Open-Meteo's bucket: whole files, unpack, put on 0.125 deg
import time,resource,os,numpy as np,urllib.request as u,json
from omfiles import OmFileReader as R
B='https://openmeteo.s3.amazonaws.com/data_run/dwd_icon_eu_native/2026/12/23/0000Z/'; ix=np.load('w/remap_eu.npy'); os.makedirs('w/om',exist_ok=True); td=tu=n=0
h=np.r_[np.arange(0,79),np.arange(81,121,3)]
for v,ic in(('temperature_2m','T_2M'),('relative_humidity_2m','TD_2M'),('wind_u_component_10m','U_10M'),('wind_v_component_10m','V_10M'),('wind_gusts_10m','VMAX_10M'),('precipitation','TOT_PREC'),('cloud_cover','CLCT')):
    t=time.time(); f=f'w/om/{v}.om'
    for k in range(5):
        try: u.urlretrieve(B+v+'.om',f); break
        except OSError: time.sleep(2)
    td+=time.time()-t; t=time.time(); n+=os.path.getsize(f); A=R(f)[0]; A=A[0] if A.ndim==3 else A
    X=A[ix.ravel()].reshape(ix.shape+(A.shape[-1],)); hh=h[-A.shape[-1]:]
    for k,x in enumerate(hh): np.save(f'w/cost/icon-eu_{ic}_PT{x:03d}H00M.npy',X[...,k].astype(np.float16))
    tu+=time.time()-t; os.remove(f)
print('MB',n//10**6,'download s',round(td,1),'unpack s',round(tu,1),'peak MB',resource.getrusage(resource.RUSAGE_SELF).ru_maxrss//1024)
