"""Why tornadoes are missed (ROUNDS.md, "The tornadoes we miss"). Run beside the work folder w: missed.py <list> <joined tables> <scores> <way> <marks a day>"""
import sys
import numpy as np, train as T, report as R, judge, scan
from collections import Counter
J=R.J; listed,nj,sc,way,rate=sys.argv[1:]; rate=float(rate)
ds=T.days('w/ch4',listed); tor=[q for q in R.O.tornadoes('w') if q['day'] in set(ds)]; D={}
for d in ds:
    t=T.Table('w/ch4',d,['_y','_t','_up','_lat','_lon','_east','_north','_track']); D[d]=(t,np.load(f'{sc}/{way}-{d}.npy'),np.load(f'{nj}/{d}.npz'))
def count(h): return sum(sum(t.b<=m<t.b+86400 for _,m in judge.marks(t,v,t.c['_up']+R.O.CALC_S,h)) for t,v,*_ in D.values())
lo,hi=1e-4,1.
for _ in range(25):
    m=(lo*hi)**.5; lo,hi=(m,hi) if count(m)>rate*len(ds) else (lo,m)
found=set(); nr=ny=0; base=[]; rng=np.random.default_rng(0)
for d,(t,v,z) in D.items():
    up=t.c['_up']+R.O.CALC_S
    at={(int(a),float(b)):i for i,(a,b) in enumerate(zip(t.track,up))}; near=[(q,J.path([q])) for q in tor if abs(q['t0']-t.b-43200)<50000]
    for k,m in judge.marks(t,v,up,hi):
        i=at[(k,m)]; got={q['id'] for q,pt in near if q['t0']<=m+1800 and q['t1']>=m-300 and J.right((up,t.c['_lat'],t.c['_lon'],t.c['_east'],t.c['_north']),i,pt)}
        found|=got; nr+=bool(got) and t.b<=m<t.b+86400; ny+=bool(t.c['_y'][i]) and t.b<=m<t.b+86400
    if not len(v): continue
    both=np.fmin(z['t_vrot'],z['t_vrot2']); both=np.where(np.isfinite(z['t_vrot'])&np.isfinite(z['t_vrot2']),both,np.nan); D[d]=(t,v,z,both,up)
    for g in np.split(np.arange(len(v)),np.flatnonzero(np.diff(t.track))+1):
        if t.c['_y'][g].any(): continue
        ok=g[np.isfinite(z['n_here'][g])]
        if not len(ok): continue
        e=up[rng.choice(ok)]; w=ok[(up[ok]>e-1800)&(up[ok]<=e)]
        base.append((np.nanmax(both[w]) if np.isfinite(both[w]).any() else -1,np.nanmax(z['n_here'][w])))
base=np.array(base); print('right marks',nr,'by the table',ny); print(len(ds),'days',len(tor),'tornadoes, level',round(hi,4),'marks',count(hi),'found',len({q['id'] for q in tor}&found),'; half hours of storms without tornado',len(base))
sla,slo=scan.SLAT,scan.SLON; rows=[]
for q in tor:
    D_=D[q['day']]; r=dict(ef=q['ef'],f=q['id'] in found,near=float(scan.km(sla,slo,q['lat'],q['lon']).min()),storm=False,look=False,b=-1,n=-99)
    if len(D_)==5:
        t,v,z,both,up=D_; pt=J.path([q]); k=np.flatnonzero((up>=q['t0']-1800)&(up<=q['t0']))
        k=k[np.array([bool(J.right((up,t.c['_lat'],t.c['_lon'],t.c['_east'],t.c['_north']),i,pt)) for i in k],bool)] if len(k) else k
        r['storm']=len(k)>0
        if len(up):
            j=(up>=q['t0']-1800)&(up<=q['t0']); r['far']=float(scan.km(t.c['_lat'][j],t.c['_lon'][j],q['lat'],q['lon']).min()) if j.any() else 999
        l=k[np.isfinite(z['n_here'][k])]; r['look']=len(l)>0
        if len(l): r['n']=np.nanmax(z['n_here'][l]); r['b']=np.nanmax(both[l]) if np.isfinite(both[l]).any() else -1
    rows.append(r)
G=['1 no storm','2 radar >100 km','3 not looked at','4 nothing to see','5 something, silent']
for share in (5,10,20):
    # Each measure alone gets half of it, so that both together are near `share` of 100.
    a,b=lo,hi=0.,100.
    for _ in range(30):
        m=(lo+hi)/2; L=np.percentile(base,100-m,axis=0); s=100*(base>=L).any(1).mean(); lo,hi=(m,hi) if s<share else (lo,m)
    L=np.percentile(base,100-lo,axis=0)
    def group(r): return G[0] if not r['storm'] else G[1] if r['near']>100 else G[2] if not r['look'] else G[4] if r['b']>=L[0] or r['n']>=L[1] else G[3]
    print(f'\n{share} of 100: rotation {L[0]:.1f} m/s, network {L[1]:.2f}')
    for name,f in (('missed',lambda r:not r['f']),('missed EF2+',lambda r:not r['f'] and r['ef']>=2),('found',lambda r:r['f'])):
        x=[r for r in rows if f(r)]; c=Counter(map(group,x)); print(f'  {name} {len(x)}: '+', '.join(f'{g[2:]} {c[g]} ({100*c[g]/max(len(x),1):.0f})' for g in G))

x=[r for r in rows if not r['f'] and not r['storm']]; far=np.array([r.get('far',999) for r in x])
print('\nmissed without a storm: nearest storm of the tables in those 30 minutes within 10 km',(far<=10).sum(),', 10 to 25 km',((far>10)&(far<=25)).sum(),', 25 to 50 km',((far>25)&(far<=50)).sum(),', farther or none',(far>50).sum())
print('EF of the missed',Counter(r['ef'] for r in rows if not r['f']),' of the found',Counter(r['ef'] for r in rows if r['f']))
import json
json.dump([dict(id=q['id'],day=q['day'],t0=q['t0'],lat=q['lat'],lon=q['lon'],g=(G[0] if not r['storm'] else G[1] if r['near']>100 else G[2] if not r['look'] else 'looked'),**{k:(v.item() if hasattr(v,'item') else v) for k,v in r.items()}) for q,r in zip(tor,rows)],open('w/missed_rows.json','w'))
