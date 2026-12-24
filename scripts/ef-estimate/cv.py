from model import *
F=table('fit');F=F[F.ef>=0];y=F.c.values;w=F.w.values;clim=np.bincount(y,w,5)/w.sum();print(len(F),np.bincount(y),clim.round(3))
Pd=oof(F,SETS['distance']);res={}
for n,(c,g,C) in {'distance':('distance',0,.1),'vrot':('vrot',0,.1),'vrot+dist':('vrot+dist',0,.1),'all':('all',0,.1),'all C.02':('all',0,.02),'all C1':('all',0,1),'gb':('all',1,0)}.items():
    p=oof(F,SETS[c],bool(g),C);res[n]=p;s=score(p,*two(p),y,w,clim,Pd);print(n,{k:round(float(v),3) for k,v in s.items() if k in('two','dumb','two_gain','rpss_clim','rpss_dist')})
p=(res['all']+res['gb'])/2;s=score(p,*two(p),y,w,clim,Pd);print('mix',round(s['two_gain'],3),round(s['rpss_clim'],3));res['mix']=p
for n in('all','gb','mix'):
    print(n)
    for a in(.05,.1,.15,.2,.25,.3,.4):
        for b in(.02,.03,.04,.05,.07,.1):
            s=score(res[n],*rng(res[n],a,b),y,w,clim)
            if s['width']<=2.5 and s['strong_weak']<=.12:print(a,b,{k:round(float(v),3) for k,v in s.items() if k not in('two','two_gain','rpss_clim')})
