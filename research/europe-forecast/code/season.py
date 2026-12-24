# February to October 2026: the locked recipe with the four archived models. Stand-in for best match: ICON-EU (0.0625 deg) where best match is ICON-EU, IFS where it is IFS
import sys; sys.path.insert(0,'scr')
import numpy as np,json,os,datetime as dt
from concurrent.futures import ProcessPoolExecutor as P
from zoneinfo import ZoneInfo
from timezonefinder import TimezoneFinder
from omfiles import OmFileReader as R
st=json.load(open('w/sel.json')); M=json.load(open('w/meta.json')); EL=np.array(M['el']); rec=np.array(M['rec']); NS=270; H=np.arange(193.)
D0=dt.date(2026,2,10); days=[D0+dt.timedelta(k) for k in range(239)]; NR=239; SRC=['stand','ifs','aifs','eu','gfs']
def h_of(m,la0,lo0,d):
    r=R(f'w/static/{m}.om'); A=r[:,:]; return np.array([A[min(max(int(round((s['lat']-la0)/d)),0),A.shape[0]-1),min(max(int(round((s['lon']-lo0)/d)),0),A.shape[1]-1)] for s in st])
def prep(k):
    from build import hourly
    d=days[k]; out={}
    for i,s in enumerate(('ifs','aifs','iconeu','gfs'),1):
        f=f'w/dyn/{s}_{d:%Y%m%d}.npz'
        if not os.path.exists(f): continue
        z=np.load(f); h=z['h']; q=np.argsort(h)
        hc=HC[s]; dz=np.where(hc<=-999,0,hc-EL)*.0065
        if s=='ifs':
            t=z['2t']-273.15; tp=np.diff(z['tp'],axis=1,prepend=0)*1000; u,v=z['10u'],z['10v']; g=z['10fg']
        else:
            t=z['temperature_2m']; step=np.diff(h,prepend=0)*3600; tp=z['precipitation_surface']*step; u,v=z['wind_u_10m'],z['wind_v_10m']; g=z['wind_gust_10m'] if 'wind_gust_10m' in z else None
        out[(i,'t')]=hourly(h,t,'t')+dz[:,None]; out[(i,'w')]=np.hypot(hourly(h,u,'l'),hourly(h,v,'l')); out[(i,'p')]=np.maximum(hourly(h,tp,'p'),0)
    # local days
    r={}
    for (i,v),a in out.items():
        for D in range(8):
            m=LD[k]==D; B=np.where(m,a,np.nan); n=m.sum(1); ok=np.isfinite(B).sum(1)>=(.9 if v=='p' else 1)*n
            for nm,f in {'t':(('hi',np.nanmax),('lo',np.nanmin)),'w':(('wx',np.nanmax),),'p':(('pr',np.nansum),)}[v]:
                r.setdefault(nm,np.full((5,NS,8),np.nan,np.float32))[i,:,D]=np.where(ok,f(B,1),np.nan)
    return k,r
import warnings; warnings.filterwarnings('ignore')
HC={'ifs':h_of('ecmwf_ifs025',-90,-180,.25),'aifs':h_of('ecmwf_aifs025_single',-90,-180,.25),'iconeu':h_of('dwd_icon_eu',29.5,-23.5,.0625),'gfs':h_of('ncep_gfs025',-90,-180,.25)}
tf=TimezoneFinder(); LD=np.zeros((NR,NS,193),np.int8)
for i,s in enumerate(st):
    z=ZoneInfo(tf.timezone_at(lat=s['lat'],lng=s['lon']))
    for k,d in enumerate(days):
        b=dt.datetime(d.year,d.month,d.day,tzinfo=dt.timezone.utc); o0=(b.astimezone(z).utcoffset().total_seconds()/3600); o1=((b+dt.timedelta(hours=192)).astimezone(z).utcoffset().total_seconds()/3600)
        if o0==o1: LD[k,i]=(np.arange(193)+int(o0))//24
        else: LD[k,i]=[((b+dt.timedelta(hours=x)).astimezone(z).date()-d).days for x in range(193)]
if __name__=='__main__':
    F={n:np.full((NR,5,NS,8),np.nan,np.float32) for n in('hi','lo','wx','pr')}
    with P(4) as ex:
        for k,r in ex.map(prep,range(NR)):
            for n in r: F[n][k]=r[n]
    icon=np.isin(rec,['eu','d2']); d2=rec=='d2'; ie=np.isin(rec,['nor','dmi','knmi','ifs'])
    idx=json.load(open('w/static/idx_dwd_icon_eu_native.json')); good=(HC['iconeu']>-999)&(np.abs(HC['iconeu']-EL)<100)
    for n in F:
        F[n][:,0][:,icon&good,:5]=F[n][:,3][:,icon&good,:5]; F[n][:,0][:,d2,:2]=np.nan
        F[n][:,0][:,ie,3:]=F[n][:,1][:,ie,3:]
    o=dict(np.load('w/obs.npz')); OUT='ENNE ENWV ENHE ENSL EHDV ENQR EHHW ENUG ENDR EHFD EHKV ENUN LIVC ENSB'.split(); ids=list(o['ids'])
    O={n:np.full((NR,NS,8),np.nan,np.float32) for n in('hi','lo','wx','rain')}
    for k,d in enumerate(days):
        h0=(d-dt.date(2026,1,1)).days*24
        for D in range(8):
            m=LD[k]==D
            for n,c,f in(('hi','tmpc',np.nanmax),('lo','tmpc',np.nanmin),('wx','sknt',np.nanmax),('rain','wet',np.nanmax)):
                B=np.where(m,o[c][:,h0:h0+193],np.nan); O[n][k,:,D]=np.where(np.isfinite(B).sum(1)>=.9*m.sum(1),f(B,1),np.nan)
    for n in O: O[n][:,[ids.index(x) for x in OUT]]=np.nan
    np.savez('w/season.npz',**{'F_'+n:F[n] for n in F},**{'O_'+n:O[n] for n in O}); print({n:[int(np.isfinite(F['hi'][:,i,:,1]).any(1).sum()) for i in range(5)] for n in('hi',)})
