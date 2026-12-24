"""data/obs/* -> data/truth.npz : hourly temp/wind/gust/precip on UTC hours from T0, daily CLI hi/lo/pcp/snow by local date"""
import json,os,numpy as np,csv,datetime as dt,calendar,concurrent.futures as cf
ids=sorted(json.load(open('data/stations.json'))); T0=calendar.timegm((2024,12,1,0,0,0)); NH=756*24; D0=dt.date(2024,12,1); ND=756
def fl(x):
    try: return float(x)
    except: return np.nan
def one(s):
    t=np.full(NH,np.nan,'f4');b=np.full(NH,99.);w=t.copy();g=t.copy();p=t.copy();dy=np.full((4,ND),np.nan,'f4')
    f=f'data/obs/{s}.csv'
    if os.path.exists(f):
        import pandas as pd
        r=pd.read_csv(f,dtype={'station':str,'wxcodes':str},low_memory=False)
        for c in('tmpf','sknt','gust','p01i','peak_wind_gust'): r[c]=pd.to_numeric(r[c],errors='coerce')
        e=((pd.to_datetime(r['valid']).values.astype('datetime64[s]').astype('i8'))-T0); h=(e+1800)//3600; off=abs(e-h*3600)/60; H=(e+3599)//3600
        ok=(off<=20)&(h>=0)&(h<NH); o=np.argsort(-off,kind='stable'); o=o[ok[o]]
        for col,arr,m in(('tmpf',t,1),('sknt',w,1.15078)):
            v=r[col].values; q=o[np.isfinite(v[o])]; arr[h[q]]=v[q]*m   # nearest report written last
        ok=(H>=0)&(H<NH); mx=np.nanmax(np.c_[r['gust'],r['peak_wind_gust'],r['sknt'],np.full(len(r),-1.)],1)*1.15078; mx[mx<0]=np.nan
        for v,arr in((mx,g),(np.where(r['p01i']<.005,0,r['p01i']),p)):
            q=ok&np.isfinite(v); a=np.full(NH,-1.); np.maximum.at(a,H[q],v[q]); arr[a>=0]=a[a>=0]
    for y in(2024,2025,2026):
        f=f'data/obs/{s}.cli{y}.json'
        if not os.path.exists(f): continue
        for r in json.load(open(f))['results']:
            i=(dt.date.fromisoformat(r['valid'])-D0).days
            if 0<=i<ND:
                for k,n in enumerate(('high','low','precip','snow')):
                    v=r.get(n); v=0. if v=='T' else (np.nan if v in('M',None) else float(v))
                    if k<2 and not -60<v<135: v=np.nan
                    dy[k,i]=v if not(k>1 and v<0.005 and v==v) else 0.
    return t,w,g,p,dy
if __name__=='__main__':
    with cf.ProcessPoolExecutor(3) as ex: R=list(ex.map(one,ids))
    np.savez_compressed('data/truth.npz',t=[r[0] for r in R],w=[r[1] for r in R],g=[r[2] for r in R],p=[r[3] for r in R],day=np.array([r[4] for r in R]))
    print('ok',np.isfinite(np.array([r[0] for r in R])).mean(1).min(),[ids[i] for i,r in enumerate(R) if np.isfinite(r[4][0]).sum()<300])
