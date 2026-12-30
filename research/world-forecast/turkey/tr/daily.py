# daily.py REGIONFOLDER FIRSTRUN LASTRUN LASTDAY OUT. Daily highs, lows and strongest wind at the reports' own hours, for each run, station, model and day ahead. LAST: no day after it is looked at.
import json,sys,numpy as np,pandas as pd,datetime as dt,os
from zoneinfo import ZoneInfo; from scipy.interpolate import CubicSpline
G=sys.argv[1]; A,B,LAST=map(dt.date.fromisoformat,sys.argv[2:5]); OUT=sys.argv[5]; D=json.load(open(f'{G}/places.json')); P=D['P']; C=D['C']; N=len(P); H=3600
# best: Open-Meteo's best match here, the models of CHAIN one after the other, each as far as it goes
M=['best','ecmwf_ifs','ecmwf_aifs025_single','ncep_gfs013','dwd_icon_global_native']; CHAIN=['dwd_icon_eu_native','dwd_icon_global_native','ecmwf_ifs']; R=[A+dt.timedelta(i) for i in range((B-A).days+1)]; BAD=set('367LoFUDHIOR')
F=np.full((3,len(R),N,len(M),8),np.nan,np.float32); O=np.full((3,len(R)+8,N),np.nan,np.float32)  # O by target day A+index
u=lambda d,z=dt.timezone.utc:dt.datetime(d.year,d.month,d.day,tzinfo=z).timestamp(); X={}
for k,p in enumerate(P):
    d=pd.read_pickle(f"obs/{p['id']}.pkl"); z=ZoneInfo(p['tz'])
    for c in('temperature','wind_speed'):
        v=pd.to_numeric(d[c],errors='coerce').where(~d[c+'_Quality_Code'].astype(str).isin(BAD)); x=pd.Series(v.values,index=d.DATE.astype('datetime64[s]').astype('int64')).dropna(); x=x[~x.index.duplicated()].sort_index()
        for j in range(O.shape[1]):
            day=A+dt.timedelta(j)
            if day>LAST: break
            s,e=u(day,z),u(day+dt.timedelta(1),z); y=x[(x.index>=s)&(x.index<e)]
            if len(y)<8 or np.diff(np.r_[y.index[-1]-(e-s),y.index,y.index[0]+(e-s)]).max()>3.01*H: continue
            X[c,k,j]=y.index.values
            if c=='temperature': O[0,j,k],O[1,j,k]=y.max(),y.min()
            else: O[2,j,k]=y.max()
for ri,r in enumerate(R):
    def ld(m,v):
        f=f'{G}/runs/{m}_{v}_{r}.npz'; return np.load(f) if os.path.exists(f) else None
    def curves(m):
        z=ld(m,'temperature_2m')
        if z is None: return None
        o=[]
        for k,p in enumerate(P):
            q=np.isfinite(z['x'][k]); e=C[m][k][2]; adj=0 if e<=-999 else (e-p['el'])*.0065; o.append(CubicSpline(z['h'][q],z['x'][k][q].astype(float)+adj,extrapolate=False) if q.sum()>3 else None)
        return o
    cur={m:curves(m) for m in dict.fromkeys(M[1:]+CHAIN)}
    for mi,m in enumerate(M):
        use=[cur[c] for c in CHAIN] if m=='best' else [cur[m]]
        if any(u is None for u in use): continue
        for k,p in enumerate(P):
            if any(u[k] is None for u in use): continue
            for L in range(1,8):
                t=X.get(('temperature',k,ri+L))
                if t is None: continue
                h=(t-u(r))/H; y=use[0][k](h)
                for more in use[1:]: y=np.where(np.isfinite(y),y,more[k](h))
                if np.isfinite(y).all(): F[0,ri,k,mi,L],F[1,ri,k,mi,L]=y.max(),y.min()
np.savez_compressed(OUT,F=F,O=O,A=str(A),runs=[str(r) for r in R]); print(F.shape,'cases',np.isfinite(F[0,:,:,0]).sum(),'days with a high per station (median)',np.median(np.isfinite(O[0]).sum(0)))
