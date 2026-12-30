# how many cases keep a control on radar, hour and season alone; no sound
import pandas as pd,numpy as np
Q=pd.read_pickle('Q.pkl');c=lambda s:np.minimum(s,75);Q['c1']=c(Q.d1);Q['c3']=c(Q.d3)
cal=dict(dist=6,rank=2,rv=8,llrot=12,rrange=25,c1=25,c3=15);import sys
if 'storms' in sys.argv: cal['ln']=1
cy=lambda x,y,n:np.minimum(abs(x-y),n-abs(x-y))
for op in(True,False):
    A=Q[(Q.case==1)&(Q.open==op)];B=Q[(Q.case==0)&(Q.open==op)];k=[]
    for r in A.itertuples():
        ok=np.ones(len(B),bool)
        for z,v in cal.items(): ok&=abs(B[z].values-getattr(r,z))<=v
        ok&=(cy(B.h.values,r.h,24)<=4)&(cy(B.doy.values,r.doy,365)<=60);k.append(ok.sum())
    k=np.array(k);print('choose' if op else 'count','cases',len(A),'days',A.day.nunique(),'weeks',A.block.nunique(),'with a control',(k>0).sum(),'median number',np.median(k),'days with',A.day[k>0].nunique())
