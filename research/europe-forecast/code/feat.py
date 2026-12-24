# daily and hourly tables: forecasts of every model (0 = replayed best match) and what was measured
import numpy as np,json,datetime as dt,glob,sys
from timezonefinder import TimezoneFinder
from zoneinfo import ZoneInfo
SRC=['best','ifs','aifs','eu','glo','d2','uk2','ukg','nor','knmi','dmi','arp','gem','gfs','aro']
st=json.load(open('w/sel.json')); NS=len(st); tf=TimezoneFinder(); tz=[ZoneInfo(tf.timezone_at(lat=s['lat'],lng=s['lon'])) for s in st]
days=[dt.date(2026,10,7)+dt.timedelta(k) for k in range(77)]; NR=len(days); ND=8
o=np.load('w/obs.npz'); NH=o['tmpc'].shape[1]; base=dt.datetime(2026,1,1,tzinfo=dt.timezone.utc)
g=np.load('w/ghcnd.npz',allow_pickle=True)
O={v:np.full((NR,NS,193),np.nan,np.float32) for v in 'twgcq'}   # q: precipitation in the report
OUT='ENNE ENWV ENHE ENSL EHDV ENQR EHHW ENUG ENDR EHFD EHKV ENUN LIVC ENSB'.split()  # platforms, a summit, a wrong position, Svalbard
o={k:o[k].copy() for k in o.files}; drop=[i for i,s in enumerate(st) if s['id'] in OUT]
for k in('tmpc','sknt','gust','cloud','snowwx'): o[k][drop]=np.nan
LD=np.full((NR,NS,193),-1,np.int8); LH=np.zeros((NR,NS,193),np.int8)
for r,d in enumerate(days):
    z=dt.datetime(d.year,d.month,d.day,tzinfo=dt.timezone.utc); h0=int((z-base).total_seconds()//3600); n=min(193,NH-h0)
    if n<=0: continue
    for v,c in zip('twgcq',('tmpc','sknt','gust','cloud','snowwx')): O[v][r,:,:n]=o[c][:,h0:h0+n]
    for k in range(NS):
        off=tz[k].utcoffset(z).total_seconds()/3600; lt=np.array([ (z+dt.timedelta(hours=int(h))).astimezone(tz[k]) for h in (0,192)])
        for h in range(193) if off!=(z+dt.timedelta(hours=192)).astimezone(tz[k]).utcoffset().total_seconds()/3600 else ():
            q=(z+dt.timedelta(hours=h)).astimezone(tz[k]); LD[r,k,h]=(q.date()-d).days; LH[r,k,h]=q.hour
        if LD[r,k,0]==-1: x=np.arange(193)+int(off); LD[r,k]=x//24; LH[r,k]=x%24
avail=[r for r,d in enumerate(days) if glob.glob(f'w/day/{d:%Y%m%d}.npz')]
F={v:np.full((NR,len(SRC),NS,193),np.nan,np.float32) for v in 'twgpc'}
for r in avail:
    z=np.load(f'w/day/{days[r]:%Y%m%d}.npz')
    for v in 'twgpc': F[v][r]=z[v]
def agg(A,fn,need):
    """A (...,station,hour) per run -> per local day; needs that many valid hours"""
    out=np.full(A.shape[:-1]+(ND,),np.nan,np.float32)
    for D in range(ND):
        m=LD==D; m=m if A.ndim==3 else m[:,None]
        B=np.where(m,A,np.nan); cnt=np.isfinite(B).sum(-1); tot=np.broadcast_to(m.sum(-1),cnt.shape); ok=(cnt>=need*tot)&(tot>0)
        with np.errstate(all='ignore'):
            x=fn(B,axis=-1)
        out[...,D]=np.where(ok,x,np.nan)
    return out
import warnings; warnings.filterwarnings('ignore')
R=dict(src=np.array(SRC),avail=np.array(avail))
for n,v,f in(('hi','t',np.nanmax),('lo','t',np.nanmin),('wx','w',np.nanmax),('gx','g',np.nanmax)):
    R['F_'+n]=agg(F[v],f,1.); R['O_'+n]=agg(O[v],f,.9)
R['F_pr']=agg(F['p'],np.nansum,1.)
S=((F['p']>=.1)&(F['t']<=1.2)).astype(np.float32); S[~(np.isfinite(F['p'])&np.isfinite(F['t']))]=np.nan
R['F_sn']=agg(S,np.nansum,.9); R['O_sn']=agg(O['q'],np.nanmax,.9)
# gauge days: candidate windows, chosen per country group later: value of GHCN-Daily for date d+D
di={str(x):i for i,x in enumerate(g['days'])}
P=np.full((NR,NS,ND+1),np.nan,np.float32)
for r,d in enumerate(days):
    for D in range(ND+1):
        i=di.get(f'{d+dt.timedelta(D):%Y%m%d}'); 
        if i is not None: P[r,:,D]=g['PRCP'][:,i]
R['gauge']=P
def win(a,b): # model rain from hour D*24+a to D*24+b (UTC)
    W=np.full(F['p'].shape[:-1]+(ND,),np.nan,np.float32)
    for D in range(ND):
        s,e=D*24+a,D*24+b
        if s<0 or e>192: continue
        W[...,D]=F['p'][...,s+1:e+1].sum(-1)
    return W
for n,a,b in(('p00',0,24),('p06',6,30),('pm18',-18,6)): R[n]=win(a,b)
np.savez('w/daily.npz',**R); np.savez('w/hourly.npz',LD=LD,LH=LH,**{'F_'+v:F[v] for v in 'twc'},**{'O_'+v:O[v] for v in 'twc'})
json.dump(dict(cc=[s['cc'] for s in st],lat=[s['lat'] for s in st],lon=[s['lon'] for s in st],id=[s['id'] for s in st],rec=json.load(open('w/recipe.json')),el=[c[2] for c in json.load(open('w/cells.json'))['best_match']]),open('w/meta.json','w'))
print('runs',len(avail),{k:v.shape for k,v in R.items() if k[:2]=='F_'})
