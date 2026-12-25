"""TEST days, held-out places whose nearest cell isn't the one the study took: which is better for the low? No tuning."""
import sys;sys.path.insert(0,'code')
import os
from vfit import *
loadobs();Q=np.load('data/valley/near.npz');nh=Q['nh'];sea=nh<-900;old=np.r_[np.load('data/dense/grid.npz')['ni'],np.load('data/valley/xgrid.npz')['ni']];other=Q['ni']!=old
ramp=lambda x,a,b:np.clip((x-a)/(b-a),0,1);DF=np.clip((30-DEP['tpi10'])/90,0,1);AMT={1:1.75,3:1.5}
R=load(TEST)
def lows(lead):
    out=[]
    for d in TEST:
        t=(np.load(f'data/valley/near/{d:%Y%m%d}.npz')['v']-273.15)*1.8+32;hrs=np.array(FS)+13-24*lead;A=np.full(len(ids),np.nan)
        for o in(5,6,7,8):
            m=off==o;k=[i for i,h in enumerate(hrs) if o<=h<=24+o];A[m]=np.nanmin(t[k][:,m],0)
        out.append(A)
    return np.array(out)
for lead in(1,3):
    dd,F,W,P,O,F0=stack(R,lead);a,_,b=S_[0 if lead==1 else 2];L=lows(lead);C=AMT[lead]*(1-ramp(P,0,40))*(1-ramp(W,3,9))*DF
    n0=a*L+b;h=np.where(sea,0,nh);ns=a*(L+.0065*(h-el)*1.8)+b
    V={'live now':F,'picked cell, rule':F0-C,'nearest cell, rule':n0-C,'nearest, moved':ns}
    g=np.isfinite(F0)&np.isfinite(O)&np.isfinite(C)&np.isfinite(n0)&(abs(F0-O)<=25)&HELD
    def line(t,m):
        m=m&g;n=m.sum(1)
        if m.sum()<100:print(t,m.sum());return
        s=lambda x:np.where(m,x,0).sum(1);e={k:abs(v-O) for k,v in V.items()}
        print(f'{t:44} n {m.sum():6} places {m.any(0).sum():4}',' | '.join(f'{k} {e[k][m].mean():.2f} lean {(v-O)[m].mean():+.2f}' for k,v in V.items()),'| nearest rule better than live %+.2f (%+.2f..%+.2f), than picked rule %+.2f (%+.2f..%+.2f)'%(*boot(s(e['live now']-e['nearest cell, rule']),n),*boot(s(e['picked cell, rule']-e['nearest cell, rule']),n)))
    T=np.ones_like(g);print('lead',lead,'control same cell equal:',np.nanmax(abs(n0-F0)[:, ~other]))
    line('all',T);line('same cell',T&~other);line('other cell, land',T&other&~sea);line('  airports',T&other&~sea&APT);line('  place below its nearest cell 100+',T&other&~sea&(el-nh<-100));line('  place above it 100+',T&other&~sea&(el-nh>100));line('sea, over 2 m high',T&sea&(el>2));line('sea all',T&sea)
print('\nPOLICY: another square than the usual one -> as live; same square -> rule')
near_=abs(np.where(sea,0,nh)-el)>100
for lead in(1,3):
    dd,F,W,P,O,F0=stack(R,lead);C=AMT[lead]*(1-ramp(P,0,40))*(1-ramp(W,3,9))*DF
    g=np.isfinite(F0)&np.isfinite(O)&np.isfinite(C)&(abs(F0-O)<=25)&HELD;G=np.where(other,F,F0-C)
    for t,m in(('all',g),('same square, over 100 m off',g&~other&near_),('  the same, old way for all over 100 m',g&near_)):
        n=m.sum(1);s=lambda x:np.where(m,x,0).sum(1);print(lead,f'{t:40} n {m.sum():6} places {m.any(0).sum():4} live {abs(F-O)[m].mean():.2f} policy {abs(G-O)[m].mean():.2f} better %+.2f (%+.2f..%+.2f)'%boot(s(abs(F-O)-abs(G-O)),n))
