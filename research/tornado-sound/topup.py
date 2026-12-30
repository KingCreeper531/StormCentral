# up to 5 more controls per case, by radar alone, now with the number of storms around matched as well
import pandas as pd,numpy as np
import storms
from multiprocessing import Pool
Q=pd.read_pickle('Q.pkl');C=pd.read_pickle('C.pkl');C=C[C.case==0].copy()
have=set(zip(Q.mic,Q.t));C=C[[k not in have for k in zip(C.mic,C.t)]].reset_index(drop=True)
C['h']=(C.t.dt.hour+C.t.dt.minute/60+C.lon/15)%24;C['doy']=C.t.dt.dayofyear
cl=lambda s:np.minimum(s,75)
for z in(C,Q): z['c1']=cl(z.d1);z['c3']=cl(z.d3)
cal=dict(dist=6,rank=2,rv=8,llrot=12,rrange=25,c1=25,c3=15);cy=lambda x,y,n:np.minimum(abs(x-y),n-abs(x-y))
def ok(B,r,c):
    g=np.ones(len(B),bool)
    for z,v in c.items(): g&=abs(B[z].values-getattr(r,z))<=v
    return g&(cy(B.h.values,r.h,24)<=4)&(cy(B.doy.values,r.doy,365)<=60)
A=Q[Q.case==1];need=np.zeros(len(C),bool)
for r in A.itertuples(): need|=ok(C,r,cal)&(C.open.values==r.open)
C=C[need].copy();print('possible',len(C))
storms.Q=C
with Pool(4) as p: C['n100']=pd.Series({k:v for d in p.map(storms.year,(2011,2012,2010,2015,2016)) for k,v in d.items()})
C['ln']=np.log2(C.n100+1);C['pick']='more';C['of']=-1;C['rep']=False
used=set();out=[];cal['ln']=1
for rd in range(5):
    for r in A.itertuples():
        g=ok(C,r,cal)&(C.open.values==r.open)&~C.index.isin(used)
        if not g.any(): continue
        B=C[g];d=sum(((B[z]-getattr(r,z))/v)**2 for z,v in cal.items());j=d.idxmin();used.add(j);C.loc[j,'of']=r.Index
N=C.loc[sorted(used)].copy()
import pick_rep;N['rep']=pick_rep.flag(N)
N.index=range(Q.index.max()+1,Q.index.max()+1+len(N))
pd.concat([Q,N]).drop(columns=['c1','c3']).to_pickle('Q.pkl');print(N.groupby('open').size())
