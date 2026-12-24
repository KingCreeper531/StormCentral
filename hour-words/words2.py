import sys;sys.path.insert(0,'code')
import numpy as np
from ev import boot
X=np.load(f'data/words/{sys.argv[1]}.npy');ci,st,l,q,s,ice,pop,hr,o,o3,sn,fz,mo,ho=X.T
def rate(m,g):# right among m by day
    k=np.unique(ci[m]);n=np.array([(m&g&(ci==c)).sum() for c in k],float);d=np.array([(m&(ci==c)).sum() for c in k],float)
    return '%.0f%% (%.0f..%.0f) n%d d%d'%(*[100*x for x in boot(n,d)],d.sum(),len(k)) if len(k) else '-'
ok=np.isfinite(q+pop+o)&(pop>=20)&(sn<=0)&(fz<=0);wet=o>=.01
kind=np.where(~wet,0,np.where(o<=.10,1,np.where(o<=.30,2,3)))
print('hours with chance>=20, not snow/ice',ok.sum(),'wet',(ok&wet).sum(),'measured l/m/h',[int((ok&(kind==k)).sum()) for k in(1,2,3)])
for nm,a in(('Blend',q),('HRRR',hr)):
    print(nm,'amount mm/h: n, then measured dry/light/moderate/heavy %, heavy within 1h, mean pop')
    e=[0,.05,.1,.25,.5,1,1.5,2,2.5,3.5,5,7.6,10,15,999]
    for lo,hi in zip(e,e[1:]):
        m=ok&(a>=lo)&(a<hi)
        if m.sum():print(f'  {lo}-{hi}: {m.sum()}',' '.join('%.0f'%(100*(kind[m]==k).mean()) for k in range(4)),'| given wet',' '.join('%.0f'%(100*(kind[m&wet]==k).mean()) for k in(1,2,3)),'| h+-1 %.0f'%(100*(o3[m]>.30).mean()),'| pop %.0f'%pop[m].mean())
    for c in(1.5,2,2.5,3):print('  light under',c,rate(ok&wet&(a<c),kind==1))
    for lo in(1.5,2,2.5,3):
        for hi in(5,7.6,10):print('  rain',lo,hi,rate(ok&wet&(a>=lo)&(a<hi),kind==2))
    for c in(5,7.6,10,12):print('  heavy from',c,rate(ok&wet&(a>=c),kind==3),'| within 1h',rate(ok&wet&(a>=c),o3>.30),'| at least moderate',rate(ok&wet&(a>=c),kind>=2))
print('best guess always light:',rate(ok&wet,kind==1))
print('SNOW: cm/h forecast vs strongest report'); S=np.isfinite(s+pop)&(pop>=20)
for lo,hi in((0,.05),(.05,.2),(.2,.5),(.5,1),(1,1.5),(1.5,2.5),(2.5,99)):
    m=S&(s>=lo)&(s<hi);w=m&(sn>0)
    print(f'  {lo}-{hi}: {m.sum()} snow reported %.0f%%'%(100*(sn[m]>0).mean() if m.sum() else 0),'given snow -/n/+',' '.join('%.0f'%(100*(sn[w]==k).mean()) for k in(1,2,3)) if w.sum() else '')
for c in(.5,1,1.5):print('  light snow under',c,rate(S&(sn>0)&(s<c)&(s>=.05),sn==1),'heavier from',c,rate(S&(sn>0)&(s>=c),sn>=2))
print('ICE: forecast ice mm vs reported freezing rain/sleet')
for lo,hi in((0,1e-9),(1e-9,.1),(.1,.25),(.25,1),(1,99)):
    m=S&(ice>=lo)&(ice<hi);print(f'  {lo}-{hi}: {m.sum()} ice reported {100*(fz[m]>0).mean() if m.sum() else 0:.0f}%')
print('ice max',np.nanmax(ice),'reported ice hours',int((S&(fz>0)).sum()))
