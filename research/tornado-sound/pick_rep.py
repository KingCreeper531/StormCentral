# hail and wind reports near a storm, as in pick.py
import pandas as pd,numpy as np
from catalogue import dist
D='../d/'
R=[]
for y in (2010,2011,2012,2015,2016):
    for k in('hail','wind'):
        q=pd.read_csv(f'{D}r-{k}-{y}.csv',header=None,dtype=str);q=q.set_axis([*'om yr mo dy date time tz st stf stn mag inj fat loss closs slat slon'.split(),*range(len(q.columns)-17)],axis=1);q=q[q.om!='om'];q[['tz','mag','slat','slon']]=q[['tz','mag','slat','slon']].apply(pd.to_numeric,errors='coerce');q=q[(q.tz==3)&((q.mag>=1)|(k=='wind'))];q['k']=k
        R.append(pd.DataFrame(dict(t=pd.to_datetime(q.date.astype(str)+' '+q.time.astype(str),errors='coerce',format='mixed')+pd.Timedelta('6h'),lat=q.slat,lon=q.slon,k=k)))
R=pd.concat(R).dropna().sort_values('t');rt=R.t.values;m1=np.timedelta64(1,'m')
def rep(r):
    t=np.datetime64(r.t);a,b=np.searchsorted(rt,[t-30*m1,t+30*m1]);w=R.iloc[a:b]
    return bool(len(w) and (dist(w.lat.values,w.lon.values,r.lat,r.lon)<=20).any())
def flag(C): return [rep(r) for r in C.itertuples()]
