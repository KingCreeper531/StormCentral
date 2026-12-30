# catalogue: stations' microphone epochs, tornadoes, MDA detections near a running microphone
import pandas as pd,numpy as np
from multiprocessing import Pool
D='../d/'
R=6371.
def dist(a,b,c,d):
    a,b,c,d=map(np.radians,(a,b,c,d)); return 2*R*np.arcsin(np.sqrt(np.sin((c-a)/2)**2+np.cos(a)*np.cos(c)*np.sin((d-b)/2)**2))
def stations():
    f=lambda n:(lambda q:q.set_axis([c.strip().strip('#').strip() for c in q.columns],axis=1))(pd.read_csv(D+n,sep='|'))
    s=pd.concat([f('ch.txt'),f('oth.txt').query("Network=='N4'")],ignore_index=True)
    s=s[(s.Channel=='BDF')&(s.SampleRate>=39)&s.SensorDescription.str.startswith('Hyperion')].copy()
    s['Location']=s.Location.fillna('')
    s['t0']=pd.to_datetime(s.StartTime); s['t1']=pd.to_datetime(s.EndTime.fillna('2100-01-01'),errors='coerce').fillna(pd.Timestamp('2100-01-01'))
    s=s[(s.t0<'2017-01-01')&(s.Longitude>-107)&(s.Latitude<50)]
    return s[['Network','Station','Location','Latitude','Longitude','t0','t1','Scale']].reset_index(drop=True)
def tors():
    t=pd.read_csv(D+'torn.csv'); assert t.yr.between(2010,2016).all()
    t['utc']=pd.to_datetime(t.date+' '+t.time)+pd.to_timedelta(np.where(t.tz==9,0,6),unit='h')
    return t[t.slat!=0][['utc','mag','slat','slon','elat','elon','len','st']].sort_values('utc').reset_index(drop=True)
def near(lat,lon,tm,S,r):
    """nearest running mic and its distance"""
    la=S.Latitude.values;lo=S.Longitude.values;t0=S.t0.values;t1=S.t1.values
    bi=np.full(len(lat),-1);bd=np.full(len(lat),1e9)
    for i in range(len(S)):
        m=np.flatnonzero((abs(lat-la[i])<r/110)&(abs(lon-lo[i])<r/70))
        if not len(m):continue
        d=dist(lat[m],lon[m],la[i],lo[i]); ok=(d<bd[m])&(d<=r)&(tm[m]-np.timedelta64(120,'m')>=t0[i])&(tm[m]+np.timedelta64(20,'m')<=t1[i])
        bi[m[ok]]=i;bd[m[ok]]=d[ok]
    return bi,bd
C='t lon lat radar cell rank scit range az llrot lldv llbase depth dstm rvk rv tvs mdeg mkts msi'.split()
def mda(y):
    m=pd.read_csv(f'{D}mda-{y}.csv.gz',comment='#',names=C,dtype={'rank':str}).drop_duplicates()
    m['t']=pd.to_datetime(m.t,format='%Y%m%d%H%M%S',errors='coerce'); m['rank']=pd.to_numeric(m['rank'].str.extract(r'(\d+)')[0]); m=m[(m['rank']>=5)&m.t.notna()&(m.lon>-108)]
    i,d=near(m.lat.values,m.lon.values,m.t.values,stations(),75)
    m['mic']=i;m['dist']=d; return m[m.mic>=0]
if __name__=='__main__':
    S=stations();T=tors();i,d=near(T.slat.values,T.slon.values,T.utc.values,S,75);T['mic']=i;T['dist']=d
    print(len(S),len(T),[(r,int((T.dist<=r).sum())) for r in(10,25,50,75)])
    with Pool(4) as p: M=pd.concat(p.map(mda,(2010,2011,2012,2015,2016)))
    S.to_pickle('S.pkl');T.to_pickle('T.pkl');M.sort_values('t').reset_index(drop=True).to_pickle('M.pkl')
    print(len(M),(M.dist<=50).sum());print(M[['rank','llrot','rv','msi','range','mkts']].describe())
