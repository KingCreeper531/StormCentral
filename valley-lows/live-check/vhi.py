"""TEST days: highs from the picked cell moved to the place's height (live) against the nearest cell, bare or moved. Blend alone, each less its own mean lean."""
import sys;sys.path.insert(0,'code')
import csv,glob
from vfit import *
Q=np.load('data/valley/near.npz');nh=Q['nh'];sea=nh<-900;old=np.r_[np.load('data/dense/grid.npz')['ni'],np.load('data/valley/xgrid.npz')['ni']];other=Q['ni']!=old
G=np.load('data/valley/ghcn/obs.npz')['v'][:,0];hi={}
for a,i in enumerate(xid):
    for k in np.where(np.isfinite(G[a]))[0]:hi[IX[i],(dt.date(2024,12,1)+dt.timedelta(int(k))).isoformat()]=float(G[a,k])
for f in glob.glob('data/valley/obs/*.csv'):
    for r in csv.DictReader(open(f)):
        if r['station'] in IX and r.get('max_temp_f'):
            try:hi[IX[r['station']],r['day']]=float(r['max_temp_f'])
            except ValueError:pass
print(len(hi),'highs')
for lead in(1,3):
    E={}
    for d in TEST:
        day=(d+dt.timedelta(lead)).isoformat();hrs=np.array(FS)+13-24*lead;k=[i for i,h in enumerate(hrs) if 14<=h<=26]
        T=lambda v:np.nanmax((v[k]-273.15)*1.8+32,0)
        P=T(np.concatenate([np.load(f'data/valley/{q}/{d:%Y%m%d}.npz')['v'][0] for q in('fc','xfc')],1));N=T(np.load(f'data/valley/near/{d:%Y%m%d}.npz')['v']);h=np.where(sea,0,nh)
        o=np.array([hi.get((i,day),np.nan) for i in range(len(ids))])
        for n,v in(('live: picked, moved',P+.0065*(NH-el)*1.8),('picked, bare',P),('nearest, moved',N+.0065*(h-el)*1.8),('nearest, bare',N)):E.setdefault(n,[]).append(v-o)
    E={n:np.array(e) for n,e in E.items()};g=np.all([np.isfinite(e)&(abs(e)<30) for e in E.values()],0)&HELD
    print('lead',lead)
    for t,m in(('all',g),('same cell',g&~other),('other cell, land',g&other&~sea),('  place 100+ below its nearest cell',g&other&~sea&(el-nh<-100)),('  above it 100+',g&other&~sea&(el-nh>100)),('sea, land place',g&sea&(el>2)),('mountain stations, same cell',g&~other&~APT),('airports',g&APT)):
        n=m.sum(1);lean={k:np.median(e[g]) for k,e in E.items()};s=lambda x:np.where(m,x,0).sum(1);A={k:abs(e-lean[k]) for k,e in E.items()};L=A['live: picked, moved']
        print(f'{t:36} n {m.sum():6} ',' | '.join(f'{k} {A[k][m].mean():.2f} lean {(e-lean[k])[m].mean():+.2f}'+('' if k[0]=='l' else ' [better %+.2f (%+.2f..%+.2f)]'%boot(s(L-A[k]),n)) for k,e in E.items()))
