"""
Measured low-level wind against the 2-hour forecast of HRRR at the radars, 22 UTC of six days.   python against_model.py <nvw> <asos> <list of days>
"""
import os
import sys

sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), "../tornado-early")]
import columns as C, surroundings as E, numpy as np, pandas as pd, datetime as dt
from scipy.spatial import cKDTree
out=[]
for day in [d for d in open(sys.argv[3]).read().split() if d not in C.D.NOT_YET][:6]:
    f=E.fields(f"hrrr.{day.replace('-','')}/conus/hrrr.t20z.wrfsfcf02.grib2"); T=dt.datetime.fromisoformat(day+'T22:00+00:00').timestamp()
    P,U=C.profiles(f'{sys.argv[1]}/{day}.parquet'); k=(abs(P.scan-T)<600)&np.isfinite(U[:,1:8]).all((1,2)); P,U=P[k],U[k]; o=~P.radar.duplicated(); P,U=P[o],U[o].copy()
    st,w=C.stations(f'{sys.argv[2]}/{day}.parquet'); s=st[st.u.notna()&(abs(st.t-T)<1200)].drop_duplicates('id'); d,i=cKDTree(C.ball(s.lat,s.lon)).query(C.ball(P.lat,P.lon)); 
    U[:,0]=s[['u','v']].to_numpy(float)[i]
    x,y=E.where(P.lat.to_numpy(),P.lon.to_numpy()); r,c=np.rint(y).astype(int),np.rint(x).astype(int)
    out.append(pd.DataFrame({'srh1':C.srh(U,f['us'][r,c].astype(float),f['vs'][r,c].astype(float),1000),'h_srh1':f['srh1'][r,c],'sh1':np.hypot(*(U[:,7]-U[:,0]).T),'h_sh1':f['sh1'][r,c],'d':d})[d<50])
q=pd.concat(out).dropna(); print('HRRR against measured,',len(q),'radars on 6 days'); print(q.corr().round(2)); print(q.describe().round(1))
