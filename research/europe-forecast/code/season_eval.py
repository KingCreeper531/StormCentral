import sys; sys.path.insert(0,'scr')
from mix import *
from concurrent.futures import ProcessPoolExecutor as P
import datetime as dt
z=dict(np.load('w/season.npz')); days=[dt.date(2026,2,10)+dt.timedelta(k) for k in range(239)]; FAR=near_weights(300,200)
V={'elsewhere':dict(mode='near',W=FAR,c=2),'airport':dict(),'no correction':dict(mode='none')}
def go(a):
    v,n,lo,hi=a; return a,run_mix(z['F_'+v],z['O_'+v],[1,2,3,4],runs=range(lo,hi),**V[n])[0][lo:hi]
if __name__=='__main__':
    J=[(v,n,lo,min(lo+60,239)) for v in('hi','lo','wx') for n in V for lo in range(0,239,60)]
    X={(v,n):np.full((239,270,8),np.nan,np.float32) for v in('hi','lo','wx') for n in V}
    with P(4) as ex:
        for (v,n,lo,hi),x in ex.map(go,J): X[(v,n)][lo:hi]=x
    np.savez('w/season_mix.npz',**{a+'|'+b:x for (a,b),x in X.items()})
    mon=np.array([d.month for d in days]); S={'late winter (from 20 Feb), March':(mon==2)&(np.arange(239)>=10)|(mon==3),'April, May':(mon==4)|(mon==5),'June to August':(mon>=6)&(mon<=8),'September to 6 October':mon>=9}
    have=np.isfinite(z['F_hi'][:,1,:,1]).any(1)&np.isfinite(z['F_hi'][:,2,:,1]).any(1)&np.isfinite(z['F_hi'][:,3,:,1]).any(1); print('runs with ifs, aifs and icon-eu:',have.sum())
    def sub(v,n,D,m,place=None): r=np.where(m&have)[0]; return X[(v,n)][r,:,D],z['F_'+v][r,0,:,D],z['O_'+v][r,:,D]
    for v in('hi','lo','wx'):
        for s,m in S.items():
            print('==',v,s)
            for D in range(0,8):
                l=[]
                for n in V:
                    a,b,o=sub(v,n,D,m); q=score(a,b,o,True,block=3)
                    if q is None: break
                    if not l: l.append(f'D{D} runs {q[5]} n={q[6]} stand-in {q[1]:.2f}')
                    l.append(f'{n} {q[2]:.0f}({q[3]:.0f},{q[4]:.0f})')
                print(' | '.join(l))
    print('== hot days, from June to August'); m=S['June to August']
    for t in(30,35,38):
        for D in(1,2,3,4):
            a,b,o=sub('hi','elsewhere',D,m); c,_,_=sub('hi','airport',D,m); q=np.isfinite(a)&np.isfinite(b)&np.isfinite(o)&np.isfinite(c); E=(o>=t)&q
            print(f' high>={t} D{D} place-days {E.sum()} on {len(set(np.where(E)[0]))} days |',' | '.join(f'{n} err {np.abs(x-o)[E].mean():.2f} bias {(x-o)[E].mean():+.2f} hit {(E&(x>=t)).sum()} false {(q&~E&(x>=t)).sum()} score {(E&(x>=t)).sum()/max(1,(q&(E|(x>=t))).sum()):.2f}' for n,x in(('stand-in',b),('elsewhere',a),('airport',c))))
    print('== chance of rain (reports), Brier')
    sf=lambda m,p:np.where(np.isfinite(m),1/(1+(.25/np.maximum(m,1e-3))**p),np.nan)
    for s,m in S.items():
        for D in(1,2,3,4,6):
            r=np.where(m&have)[0]; x=z['F_pr'][r][:,:,:,D]; w=z['O_rain'][r,:,D]; w=np.where(w>0,1.,w); q=score(np.nanmean(sf(x[:,1:],1.5),1),sf(x[:,0],1.),w,True,kind='mse')
            if q: print(f' {s} D{D} wet {100*np.nanmean(w):.0f}% mix {q[0]:.3f} stand-in {q[1]:.3f} gain {q[2]:.0f}({q[3]:.0f},{q[4]:.0f})')
