"""canada-mix/RULES.md, test C: today's high seen from 12 UTC. Counted once."""
import numpy as np,json,datetime as dt
import canada as c
T=json.load(open('data/models/truth_ca.json')); Z=np.load('data/models/cc/pick.npz'); ids=[str(i) for i in Z['ids']]; el=Z['el']; lo=Z['lo']; off=np.round(lo/15).astype(int); D=[dt.date(2026,9,28)+dt.timedelta(3*i) for i in range(29)]; H=np.arange(0,60)
A,B,O=(np.full((len(D),len(ids)),np.nan) for _ in range(3))
for j,d in enumerate(D):
    q={}
    for m in('ncep_nbm_conus','ncep_rrfs_conus','ncep_rrfs_north_america','ncep_gfs013'):
        z=np.load(f'data/models/cc/f/{m}_{d}.npz')
        if 'none' in z.files: q=None; print('missing',d,m); break
        sh=(Z[m+'_h']-np.where(np.isfinite(el),el,Z[m+'_h']))*.0065; q[m]=c.smooth(z['h'].astype(int),z['t'],H)+sh[:,None]
    if q is None: continue
    b=c.join(q['ncep_rrfs_conus'],q['ncep_rrfs_north_america'],q['ncep_gfs013']); n=q['ncep_nbm_conus']
    for i,s in enumerate(ids):
        e=24-off[i]-12  # hours from 12 UTC to the end of the local day
        x,y=b[i,1:e+1],n[i,1:e+1]; o=T[s].get(f'{d:%Y%m%d}',{})
        if np.isfinite(x).all() and np.isfinite(y).all() and 'TMAX' in o:
            hb,hn=c.F(x.max()),c.F(y.max()); v=.755*hn+.249*hb; B[j,i]=hb; A[j,i]=v+1.161*np.clip(v/38,0,1); O[j,i]=c.F(o['TMAX'])
rng=np.random.default_rng(3)
def gain(m):
    ok=np.isfinite(A)&m[None]; p,q=(np.where(ok,np.abs(x-O),0) for x in(B,A)); d=(p-q).sum(1); k=ok.sum(1); g=k>0; d,k=d[g],k[g]; i=rng.integers(0,len(d),(2000,len(d))); x=d[i].sum(1)/k[i].sum(1); return p.sum()/ok.sum(),q.sum()/ok.sum(),d.sum()/k.sum(),*np.percentile(x,[5,95]),int(ok.sum()),len(d)
r={n:gain(m) for n,m in(('all',lo<0),('East',lo>-90),('West',lo<=-90))}
for n,g in r.items(): print(f"today's high, {n}: {c.say(g)}")
print('PASSES' if r['all'][3]>0 and r['all'][2]>=.1 and not any(g[4]<0 and g[2]<=-.1 for g in r.values()) else 'DOES NOT PASS')
