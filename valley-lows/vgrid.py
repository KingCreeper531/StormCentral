import sys;sys.path.insert(0,'code')
import json,numpy as np,grids
X=json.load(open('data/valley/extra.json'));ids=sorted(X)
grids.la=np.array([X[i]['lat'] for i in ids]);grids.lo=np.array([X[i]['lon'] for i in ids]);grids.el=np.array([X[i]['elev'] for i in ids],float)
b=grids.idxget('https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.20260615/13/core/blend.t13z.core.f071.co.grib2',':TMP:2 m above ground:71 hour fcst:');A,O,V,n=grids.latlon(b);q=grids.pick(A,O,grids.om('ncep_nbm_conus').reshape(n),n)
np.savez('data/valley/xgrid.npz',ni=q[0],nh=q[1]);d=grids.el-q[1];print('height off grid',np.percentile(d,[1,5,25,50,75,95,99]),'100 m+ off %.1f%%'%(100*(abs(d)>100).mean()),'200 m+ %.1f%%'%(100*(abs(d)>200).mean()))
from vdepth import depth
T={}
for i in ids:
    for k,v in depth(X[i]['lat'],X[i]['lon']).items():T.setdefault(k,[]).append(v)
np.savez('data/valley/xdepth.npz',**{k:np.array(v) for k,v in T.items()})
