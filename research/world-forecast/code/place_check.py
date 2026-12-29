import json,sys,numpy as np,fsspec
sys.path.insert(0,'../europe-forecast/code'); sys.dont_write_bytecode=True
from grid import Gauss,LL; from omfiles import OmFileReader as R
g={'ecmwf_ifs':Gauss('x'),'ncep_gfs013':LL('x',-89.912125,-180,0.11714935,0.1171875)}; fs=fsspec.filesystem('s3',anon=True); w=0;n=0
o=json.load(open('nodeom/chk.json')); F={}
for v in o[0][2]:
    m='ncep_gfs013' if v=='uv_index' else 'ecmwf_ifs'; f=R.from_fsspec(fs,f'openmeteo/data_run/{m}/2026/12/28/0000Z/{v}.om')
    for la,lo,r in o:
        j,i=g[m].ix(la,lo); x=np.ravel(f[j:j+1,i:i+1,:]).astype(float); y=np.array([np.nan if q is None else q for q in r[v]],float); assert len(x)==len(y); a=np.isfinite(x); assert (a==np.isfinite(y)).all(),v; n+=a.sum(); w=max(w,np.abs(x-y)[a].max())
    print(v,f.shape,'nan',int((~a).sum()))
print('values',n,'largest difference',w)
