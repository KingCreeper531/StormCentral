# how many listed rotations (all rows) within 100 km of the microphone in the 30 minutes before; joins Q.pkl as n100
import pandas as pd,numpy as np
from multiprocessing import Pool
from catalogue import dist,D,C as COL
Q=pd.read_pickle('Q.pkl');S=pd.read_pickle('S.pkl')
def year(y):
    m=pd.read_csv(f'{D}mda-{y}.csv.gz',comment='#',names=COL,dtype={'rank':str}).drop_duplicates()
    m['t']=pd.to_datetime(m.t,format='%Y%m%d%H%M%S',errors='coerce');m['rank']=pd.to_numeric(m['rank'].str.extract(r'(\d+)')[0]);m=m[(m['rank']>=5)&(m['range']<=80)&m.t.notna()].sort_values('t')
    t=m.t.values;la=m.lat.values;lo=m.lon.values;o={}
    for r in Q[Q.t.dt.year==y].itertuples():
        a,b=np.searchsorted(t,[np.datetime64(r.t)-np.timedelta64(30,'m'),np.datetime64(r.t)]);s=S.loc[r.mic];o[r.Index]=int((dist(la[a:b],lo[a:b],s.Latitude,s.Longitude)<=100).sum())
    return o
if __name__=='__main__':
    with Pool(4) as p: o={k:v for d in p.map(year,(2011,2012,2010,2015,2016)) for k,v in d.items()}
    Q['n100']=pd.Series(o);Q['ln']=np.log2(Q.n100+1);Q.to_pickle('Q.pkl')
    print(Q.groupby(['open','case']).n100.quantile([.1,.25,.5,.75,.9]).unstack())
