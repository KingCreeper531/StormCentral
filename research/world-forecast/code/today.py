# Table d: how far today's answer (ECMWF 9 km as stand-in for best match) is off, by region. Open days only.
import pandas as pd,numpy as np,json,glob,datetime as dt,warnings
from zoneinfo import ZoneInfo
from scipy.interpolate import CubicSpline
warnings.filterwarnings('ignore')
P=pd.read_csv('stations.csv',keep_default_na=False); C=json.load(open('cells.json')); H=3600; LAST=dt.date(2026,11,27); BAD=set('367LoFUDHIOR')
def series(m,v,d):
    z=np.load(f'runs/{m}_{v}_{d}.npz'); return z['h'],z['x'].astype(float)
def fine(h,y):
    q=np.isfinite(y)
    if q.sum()<4: return None
    return CubicSpline(h[q],y[q],extrapolate=False)
obs=[]
for k,p in P.iterrows():
    d=pd.read_pickle(f'obs/{p.id}.pkl'); o={}
    for c in('temperature','wind_speed'):
        v=pd.to_numeric(d[c],errors='coerce'); qc=d.get(c+'_Quality_Code'); 
        if qc is not None: v=v.where(~qc.astype(str).isin(BAD))
        x=pd.Series(v.values,index=(d.DATE.astype('datetime64[s]').astype('int64'))).dropna(); o[c]=x[~x.index.duplicated()].sort_index()
    obs.append(o)
RUNS=sorted({f.split('_')[-1][:10] for f in glob.glob('runs/ecmwf_ifs_temperature_2m_*')}); rows=[]; odd=0
for r in RUNS:
    d0=dt.date.fromisoformat(r); r0=dt.datetime(d0.year,d0.month,d0.day,tzinfo=dt.timezone.utc).timestamp()
    h,T=series('ecmwf_ifs','temperature_2m',r); hu,U=series('ecmwf_ifs','wind_u_component_10m',r); hv,Vv=series('ecmwf_ifs','wind_v_component_10m',r); ha,A=series('ecmwf_aifs025_single','temperature_2m',r)
    for k,p in P.iterrows():
        ei,ea=C['ecmwf_ifs'][k][2],C['ecmwf_aifs025_single'][k][2]
        if ei>-999 and abs(ei-p.el)>300: continue
        f=fine(h,T[k]+(0 if ei<=-999 else (ei-p.el)*.0065)); a=fine(ha,A[k]+(0 if ea<=-999 else (ea-p.el)*.0065)); w=fine(hu,np.hypot(U[k],Vv[k])); z=ZoneInfo(p.tz)
        for D in(1,3,5,7):
            day=d0+dt.timedelta(D)
            if day>LAST: continue
            s=dt.datetime(day.year,day.month,day.day,tzinfo=z).timestamp(); n=day+dt.timedelta(1); e=dt.datetime(n.year,n.month,n.day,tzinfo=z).timestamp()
            for c,fs in(('temperature',(f,a)),('wind_speed',(w,))):
                x=obs[k][c]; x=x[(x.index>=s)&(x.index<e)]
                if len(x)<8 or np.diff(np.r_[x.index[-1]-(e-s),x.index,x.index[0]+(e-s)]).max()>3.01*H: continue
                t=(x.index.values-r0)/H; g=[q(t) if q is not None else np.full(len(t),np.nan) for q in fs]
                if not np.isfinite(g[0]).all(): continue
                if c=='wind_speed': rows.append((r,D,k,'wind',x.max(),g[0].max(),np.nan)); continue
                for nm,fn in(('high',np.max),('low',np.min)):
                    b,ai=fn(g[0]),fn(g[1]); 
                    if abs(fn(x.values)-b)>25 and abs(fn(x.values)-ai)>25: odd+=1; continue
                    rows.append((r,D,k,nm,fn(x.values),b,ai))
R=pd.DataFrame(rows,columns='run D k what obs best aifs'.split()); R['region']=R.k.map(P.region); R['country']=R.k.map(P.country); R['away']=R.k.map(P.kept_away); R['target']=pd.to_datetime(R.run)+pd.to_timedelta(R.D,unit='D'); R.to_pickle('today.pkl'); print('cases',len(R),'odd left out',odd)
R['e']=(R.best-R.obs).abs(); R['s']=R.best-R.obs; R['ea']=(R.aifs-R.obs).abs(); R['em']=((R.aifs+R.best)/2-R.obs).abs()
rng=np.random.default_rng(0)
def rg(x,c):
    g=x.groupby('target')[c].agg(['sum','count']); n=len(g); st=rng.integers(0,n,(2000,(n+2)//3)); ix=(st[:,:,None]+np.arange(3)).reshape(2000,-1)[:,:n]%n; q=g['sum'].values[ix].sum(1)/g['count'].values[ix].sum(1); return np.percentile(q,[2.5,97.5])
out=[]
for reg,x in R.groupby('region'):
    for w in('high','low','wind'):
        row=[reg,w,x.k.nunique()]
        for D in(1,3,5,7):
            y=x[(x.what==w)&(x.D==D)]; a,b=rg(y,'e'); row.append(f'{y.e.mean():.2f} ({a:.2f}–{b:.2f})')
        y=x[(x.what==w)&(x.D<=5)]; b=y.groupby('k').s.mean(); row+=[f'{y.s.mean():+.2f}',f'{b.abs().mean():.2f}']
        if w!='wind': row+=[f'{100*(1-y.ea.mean()/y.e.mean()):.0f} %',f'{100*(1-y.em.mean()/y.e.mean()):.0f} %']
        else: row+=['','']
        out.append(row)
O=pd.DataFrame(out,columns=['region','what','stations','day 1','day 3','day 5','day 7','mean error','typical lasting error of a station','AIFS alone smaller by','plain mean of the two smaller by']); O.to_csv('today.csv',index=False); print(O.to_string())
