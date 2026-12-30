# radar side: up to 4 matched controls per case, and up to 2 more with a hail or wind report; within the same split
import pandas as pd,numpy as np
from catalogue import dist
C=pd.read_pickle('C.pkl');D='../d/'
C=C[C['first']].sort_values('t').reset_index(drop=True)
c1=C[C.case==1]; keep=[];last={}
for i,r in c1.iterrows():                       # one case per microphone and 30 minutes, the first
    if r.mic in last and (r.t-last[r.mic]).total_seconds()<1800: continue
    keep.append(i);last[r.mic]=r.t
C=pd.concat([C.loc[keep],C[C.case==0]]).reset_index(drop=True)
R=[]
for y in (2010,2011,2012,2015,2016):
    for k in('hail','wind'):
        q=pd.read_csv(f'{D}r-{k}-{y}.csv',header=None,dtype=str);q=q.set_axis([*'om yr mo dy date time tz st stf stn mag inj fat loss closs slat slon'.split(),*range(len(q.columns)-17)],axis=1);q=q[q.om!='om'];q[['tz','mag','slat','slon']]=q[['tz','mag','slat','slon']].apply(pd.to_numeric,errors='coerce');q=q[(q.tz==3)&((q.mag>=1)|(k=='wind'))];q['k']=k
        R.append(pd.DataFrame(dict(t=pd.to_datetime(q.date.astype(str)+' '+q.time.astype(str),errors='coerce',format='mixed')+pd.Timedelta('6h'),lat=q.slat,lon=q.slon,k=k)))
R=pd.concat(R).dropna().sort_values('t');rt=R.t.values;m1=np.timedelta64(1,'m')
def rep(r):
    t=np.datetime64(r.t);a,b=np.searchsorted(rt,[t-30*m1,t+30*m1]);w=R.iloc[a:b]
    return bool(len(w) and (dist(w.lat.values,w.lon.values,r.lat,r.lon)<=20).any())
C['rep']=[rep(r) for r in C.itertuples()]
C['h']=(C.t.dt.hour+C.t.dt.minute/60+C.lon/15)%24   # sun time
C['doy']=C.t.dt.dayofyear
def X(d):
    cl=lambda s:np.minimum(s,75)/15
    ang=2*np.pi*d.h/24
    return np.c_[d.dist/6,np.minimum(d['rank'],12)/1.5,d.rv/8,d.llrot/9,d.rrange/18,cl(d.d1),cl(d.d2),cl(d.d3),1.5*np.cos(ang),1.5*np.sin(ang)]
C['pick']='';C.loc[C.case==1,'pick']='case';C['of']=-1
for op in(True,False):
    A=C[(C.case==1)&(C.open==op)];used=set()
    for kind,n in(('plain',6),('report',2)):
        B=C[(C.case==0)&(C.open==op)&((C.rep)|(kind=='plain'))];xb=X(B);ix=B.index.values;xa=X(A)
        for rd in range(n):
            for i,x in zip(A.index,xa):
                d=((xb-x)**2).sum(1);d[[j in used for j in ix]]=1e9;dh=abs(B.h.values-C.h[i]);ds=abs(B.doy.values-C.doy[i]);d[(abs(B['dist'].values-C.dist[i])>6)|(np.minimum(dh,24-dh)>4)|(np.minimum(ds,365-ds)>60)]=1e9;j=d.argmin()
                if d[j]<16: used.add(ix[j]);C.loc[ix[j],'pick']=kind;C.loc[ix[j],'of']=i
Q=C[C.pick!=''].copy();Q.to_pickle('Q.pkl')
print(Q.groupby(['open','pick']).agg(n=('t','size'),days=('day','nunique'),weeks=('block','nunique'),rep=('rep','mean')))
print(Q.groupby(['open','case'])[['dist','rank','rv','llrot','rrange','d1','d3']].median())
print(Q[Q.case==1].groupby('open').mag.value_counts().unstack(), Q[Q.case==1].groupby(pd.cut(Q[Q.case==1].dist,[0,10,25,50])).size().to_dict())
