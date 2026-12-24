import sys; sys.path.insert(0,'scr')
from mix import *
import datetime as dt
s=dict(np.load('w/season.npz')); g=np.load('w/ghcnd.npz',allow_pickle=True); P=g['PRCP']; cid=np.array([m[:2] for m in g['PRCP_id']]); d0=dt.date(2026,2,10); ix={str(x):i for i,x in enumerate(g['days'])}
print('heavy rain, February to 6 October, gauges; local days against the gauge day, best of the two ways a country may date it')
have=np.isfinite(s['F_hi'][:,1,:,1]).any(1)
for D in(1,2,3,4):
    r=np.where(have)[0]; x=s['F_pr'][r][:,:,:,D]; nx=s['F_pr'][r]
    o=np.full((len(r),270),np.nan)
    for a_,k in enumerate(r): 
        i=ix.get(f'{d0+dt.timedelta(int(k)+D):%Y%m%d}'); 
        if i is not None: o[a_]=P[:,i]
    # date habit by country: same day or the day after
    m=np.nanmean(x[:,1:],1); 
    for c in set(cid)-{''}:
        q=cid==c; o1=np.full((len(r),q.sum()),np.nan)
        for a_,k in enumerate(r):
            i=ix.get(f'{d0+dt.timedelta(int(k)+D+1):%Y%m%d}'); 
            if i is not None: o1[a_]=P[q,i]
        cc=lambda y:np.corrcoef(np.sqrt(m[:,q][np.isfinite(m[:,q])&np.isfinite(y)]),np.sqrt(y[np.isfinite(m[:,q])&np.isfinite(y)]))[0,1] if (np.isfinite(m[:,q])&np.isfinite(y)).sum()>50 else -1
        if cc(o1)>cc(o[:,q]): o[:,q]=o1
    b=x[:,0]; md=np.nanmedian(x[:,1:],1); q=np.isfinite(b)&np.isfinite(o)&np.isfinite(m)
    s1=score(m,b,o,True); l=[f'D{D} n={q.sum()} amount error stand-in {s1[1]:.2f} mean {s1[2]:.0f}({s1[3]:.0f},{s1[4]:.0f})%']
    for t in(10,20,40):
        E=(o>=t)&q; 
        for nm,f in(('stand-in',b),('mean',m)): h=(E&(f>=t)).sum(); l.append(f'>={t} {nm} hit {h}/{E.sum()} false {(q&~E&(f>=t)).sum()} score {h/max(1,(q&(E|(f>=t))).sum()):.2f}')
        fr=np.nanmean(np.where(np.isfinite(x[:,1:]),1/(1+(t/np.maximum(x[:,1:],1e-3))**1.5),np.nan),1); fb=1/(1+(t/np.maximum(b,1e-3))**1.); sb=score(fr,fb,np.where(q,E*1.,np.nan),True,kind='mse'); l.append(f'chance {sb[2]:.0f}({sb[3]:.0f},{sb[4]:.0f})%')
    print(' | '.join(l))
