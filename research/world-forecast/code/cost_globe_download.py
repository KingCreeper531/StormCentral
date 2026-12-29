# One run of the globe at 25 km: whole files of three models, put on one grid by tiles, corrected, written once.
import requests,time,resource,os,sys,numpy as np
from omfiles import OmFileReader as R
B='https://openmeteo.s3.amazonaws.com/data_run/'; os.makedirs('dl',exist_ok=True); S=requests.Session()
V='temperature_2m relative_humidity_2m wind_u_component_10m wind_v_component_10m precipitation cloud_cover snowfall_water_equivalent wind_gusts_10m'.split()
M={'ecmwf_ifs025':V,'ecmwf_aifs025_single':V[:7],'ncep_gfs025':['wind_gusts_10m','visibility']}
t=time.time(); n=0
for m,vs in M.items():
    for v in vs:
        r=S.get(f'{B}{m}/2026/12/27/0000Z/{v}.om',timeout=300); r.raise_for_status(); open(f'dl/{m}.{v}.om','wb').write(r.content); n+=len(r.content); del r
print('download MB',round(n/1e6),'s',round(time.time()-t,1),flush=True)
for m,vs in M.items():
    r=R(f'dl/{m}.{vs[0]}.om'); print(m,r.shape,r.chunks if hasattr(r,'chunks') else '')
