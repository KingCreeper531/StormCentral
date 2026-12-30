# radar side only: cases, control candidates. No sound here.
import pandas as pd,numpy as np
from catalogue import dist
S=pd.read_pickle('S.pkl');T=pd.read_pickle('T.pkl');M=pd.read_pickle('M.pkl')
M=M[(M['range']<=80)].reset_index(drop=True)   # nautical miles
T['block']=((T.utc-pd.Timedelta('12h')-pd.Timestamp('2010-01-01')).dt.days//7)
mt=M.t.values;tt=T.utc.values;m1=np.timedelta64(1,'m')
def rot(t,la,lo):
    a,b=np.searchsorted(mt,[t-15*m1,t+5*m1]);w=M.iloc[a:b];w=w[dist(w.lat.values,w.lon.values,la,lo)<=15]
    return None if not len(w) else (w['rank'].max(),w.rv.max(),w.llrot.max(),w['range'].min())
def approach(t,sla,slo):
    """nearest listed rotation to the microphone in three pieces of the half hour"""
    o=[]
    for x,y in((-30,-20),(-20,-10),(-10,0)):
        a,b=np.searchsorted(mt,[t+x*m1,t+y*m1]);w=M.iloc[a:b];d=dist(w.lat.values,w.lon.values,sla,slo) if len(w) else [];o.append(min(d) if len(d) else 999.)
    return o
def torn_near(t,la,lo,r,x,y,skip=None):
    a,b=np.searchsorted(tt,[t+x*m1,t+y*m1],side='left');w=T.iloc[a:b];d=np.minimum(dist(w.slat.values,w.slon.values,la,lo),dist(np.where(w.elat==0,w.slat,w.elat),np.where(w.elon==0,w.slon,w.elon),la,lo)) if len(w) else np.array([]);return bool((d<=r).any())
def year(Y):
    rows=[];why={}
    for r in T[(T.mic>=0)&(T.dist<=50)&(T.utc.dt.year==Y)].itertuples():
        s=S.loc[r.mic];t=np.datetime64(r.utc)
        q=rot(t,r.slat,r.slon)
        if q is None: why['no rotation listed']=why.get('no rotation listed',0)+1;continue
        first=not torn_near(t,s.Latitude,s.Longitude,50,-90,0)
        rows.append((1,r.utc,r.mic,r.dist,r.slat,r.slon,r.mag,first,*q,*approach(t,s.Latitude,s.Longitude)))
    # controls: local maxima of rotation
    P=M[(M.dist<=50)&(M.t.dt.year==Y)].copy();P['score']=P['rank']*1000+P.rv
    P=P.sort_values('score',ascending=False);tk=[];byday={}
    for r in P.itertuples():
        t=np.datetime64(r.t);k=(r.mic,);L=byday.setdefault(r.mic,[])
        if any(abs((t-u)/m1)<=60 for u in L):continue     # one anchor per microphone and hour
        L.append(t)
        s=S.loc[r.mic]
        if torn_near(t,r.lat,r.lon,75,-90,60) or torn_near(t,s.Latitude,s.Longitude,50,-90,60):continue
        q=rot(t,r.lat,r.lon);tk.append((0,r.t,r.mic,r.dist,r.lat,r.lon,-1,True,*q,*approach(t,s.Latitude,s.Longitude)))
    return rows,tk,why
from multiprocessing import Pool
with Pool(4) as p: R=p.map(year,[2011,2012,2015,2016,2010],chunksize=1)
rows=sum((r[0] for r in R),[]);tk=sum((r[1] for r in R),[]);why=sum(r[2].get('no rotation listed',0) for r in R)
C=pd.DataFrame(rows+tk,columns='case t mic dist lat lon mag first rank rv llrot rrange d1 d2 d3'.split())
free=set(open('../d/free1516.txt').read().split())          # the free days of 2015 and 2016
def isfree(t):
    d=(t-pd.Timedelta('12h')).dt.strftime('%Y-%m-%d');return d.str[:4].isin(['2010','2011','2012'])|d.isin(free)
C=C[isfree(C.t-pd.Timedelta('95min'))&isfree(C.t+pd.Timedelta('65min'))].reset_index(drop=True)   # nothing may reach into a shut day
C['block']=((C.t-pd.Timedelta('12h')-pd.Timestamp('2010-01-01')).dt.days//7);C['open']=C.block%3==0
C['day']=(C.t-pd.Timedelta('12h')).dt.date
C.to_pickle('C.pkl');print(why)
print(C.groupby(['case','first','open']).agg(n=('t','size'),days=('day','nunique')))
