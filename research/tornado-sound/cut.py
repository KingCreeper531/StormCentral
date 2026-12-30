# cuts every list to the free days (12 to 12 UTC) unseen, deletes the rest; prints no row and no per-day number
import pandas as pd,glob,os,gzip
free=set(open('../d/free1516.txt').read().split())
def ok(t): 
    d=(t-pd.Timedelta('12h')).dt.strftime('%Y-%m-%d');y=d.str[:4]
    return (y.isin(['2010','2011','2012'])|d.isin(free))&t.notna()
os.chdir('../d')
for f in glob.glob('*-201[34].csv.gz')+glob.glob('r-*-201[34].csv'): os.remove(f)
t=pd.read_csv('torn.csv');u=pd.to_datetime(t.date+' '+t.time)+pd.to_timedelta([0 if z==9 else 6 for z in t.tz],unit='h');t[ok(u)].to_csv('torn.csv',index=False)
for y in(2015,2016):
    for k in('mda','tvs'):
        L=[l for l in gzip.open(f'{k}-{y}.csv.gz','rt') if not l.startswith('#')]
        s=pd.to_datetime(pd.Series([l[:14] for l in L]),format='%Y%m%d%H%M%S',errors='coerce');K=[l for l,g in zip(L,ok(s)) if g]
        gzip.open(f'{k}-{y}.csv.gz','wt').writelines(K)
    for k in('hail','wind'):
        q=pd.read_csv(f'r-{k}-{y}.csv',header=None,dtype=str)
        s=pd.to_datetime(q[4]+' '+q[5],errors='coerce',format='mixed')+pd.Timedelta('6h');q[ok(s)].to_csv(f'r-{k}-{y}.csv',header=False,index=False)
