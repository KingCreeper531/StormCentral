# daily.py REGIONFOLDER FIRSTRUN LASTRUN LASTDAY OUT. Daily highs, lows and strongest wind at the reports' own hours, for each run, station, model and day ahead. LAST: no day after it is looked at.
import json,sys,numpy as np,pandas as pd,datetime as dt,os
from zoneinfo import ZoneInfo; from scipy.interpolate import CubicSpline
G=sys.argv[1]; A,B,LAST=map(dt.date.fromisoformat,sys.argv[2:5]); OUT=sys.argv[5]; D=json.load(open(f'{G}/places.json')); P=D['P']; C=D['C']; N=len(P); H=3600
M=['ecmwf_ifs','ecmwf_aifs025_single','ncep_gfs013','dwd_icon_global_native']; R=[A+dt.timedelta(i) for i in range((B-A).days+1)]; BAD=set('367LoFUDHIOR')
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
    for mi,m in enumerate(M):
        z=ld(m,'temperature_2m')
        if z is None: continue
        w=(ld(m,'wind_u_component_10m'),ld(m,'wind_v_component_10m')) if mi==0 else None
        if w and None in w: w=None  # wind isn't read any more
        for k,p in enumerate(P):
            q=np.isfinite(z['x'][k]); e=C[m][k][2]; adj=0 if e<=-999 else (e-p['el'])*.0065; f=CubicSpline(z['h'][q],z['x'][k][q].astype(float)+adj,extrapolate=False); g=CubicSpline(w[0]['h'],np.hypot(w[0]['x'][k],w[1]['x'][k]),extrapolate=False) if w else None
            for L in range(1,8):
                t=X.get(('temperature',k,ri+L))
                if t is not None:
                    y=f((t-u(r))/H)
                    if np.isfinite(y).all(): F[0,ri,k,mi,L],F[1,ri,k,mi,L]=y.max(),y.min()
                t=X.get(('wind_speed',k,ri+L)) if g else None
                if t is not None:
                    y=g((t-u(r))/H)
                    if np.isfinite(y).all(): F[2,ri,k,0,L]=y.max()
np.savez_compressed(OUT,F=F,O=O,A=str(A),runs=[str(r) for r in R]); print(F.shape,'cases',np.isfinite(F[0,:,:,0]).sum(),'days with a high per station (median)',np.median(np.isfinite(O[0]).sum(0)))
