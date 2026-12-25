import sys; sys.path.insert(0,'scr')
from browser import *
import datetime as dt; from zoneinfo import ZoneInfo; from timezonefinder import TimezoneFinder
pick=json.load(open('w/live/pick.json')); st=json.load(open('w/sel.json')); tf=TimezoneFinder(); g=dict(np.load('w/engine.npz')); D0=dt.date(2026,2,10)
C=json.load(open('w/engine_coef.json')); L={v:np.full((239,270,6),np.nan) for v in('hi','lo')}; import os
import glob; X={}
for f in sorted(glob.glob('w/live/p2/*.json'),key=lambda f:int(f.split('_')[-1][:-5])):
    e=json.load(open(f))
    for k,x in zip(e['places'],e['data']):
        for h,v in x['hourly'].items(): X.setdefault(k,{}).setdefault(h,[]).extend(v)
for k,h in X.items():
        x=dict(hourly=h)
        z=ZoneInfo(tf.timezone_at(lat=st[k]['lat'],lng=st[k]['lon'])); t=x['hourly']['time']; day=np.array([(dt.datetime.fromtimestamp(a,z).date()-D0).days for a in t])
        for D in range(1,6):
            y=np.array([np.nan if a is None else a for a in x['hourly'][f'temperature_2m_previous_day{D}']],float)
            o=np.argsort(day,kind='stable'); 
            for n in range(D,240):
                q=y[day==n]
                if len(q)>=23 and np.isfinite(q).all() and n-D<239: L['hi'][n-D,k,D]=q.max(); L['lo'][n-D,k,D]=q.min()
print('places with live values',int(np.isfinite(L['hi'][:,:,1]).any(0).sum()),'of',len(pick)); mon=np.array([(D0+dt.timedelta(int(x))).month for x in range(250)])
S={'10 Feb-Mar':(2,3),'Apr-May':(4,5),'Jun-Aug':(6,7,8),'Sep-6 Oct':(9,10)}
def G(p,b,y,T):
    q=np.isfinite(p)&np.isfinite(b)&np.isfinite(y); return gain(p[q],b[q],y[q],T[q],np.ones(q.sum(),bool)),q
for v in('hi','lo'):
    for D in(1,2,3,4,5):
        r=np.arange(0,232); live=L[v][r][:,:,D]; o=s['O_'+v][r][:,:,D]; sd=s['F_'+v][r][:,0,:,D] if False else s['F_'+v][r,0][:,:,D]; bl=g['s_'+v][r][:,:,D]; w=C[f'{v}{D}']; T=np.repeat((r+D)[:,None],270,1)
        q=np.isfinite(live)&np.isfinite(o)&np.isfinite(sd); e=lambda x,q:np.abs(x-o)[q].mean()
        l=[f'{v} D{D} live v stand-in, same cases n {q.sum()}: live {e(live,q):.2f} stand-in {e(sd,q):.2f} ({100*(e(sd,q)/e(live,q)-1):+.0f}%)']
        if v=='hi': up=np.clip((np.array(M['el'],float)-750)/500,0,1)[None,:] if D<=2 else 0
        for nm,b in(('mix with stand-in inside',sd),('mix with live inside',live)):
            p=w[0]*bl+w[1]*b+w[2]
            if v=='hi': p=(1-up)*p+up*b; p=np.where(p<b,p+np.clip((b-36)/2,0,1)*(b-p),p)
            l.append(nm+': all '+G(p,live,o,T)[0]+' '+' '.join(f'{n} {G(np.where(np.isin(mon[r+D],m)[:,None],p,np.nan),live,o,T)[0]}' for n,m in S.items()))
        print(' | '.join(l))
