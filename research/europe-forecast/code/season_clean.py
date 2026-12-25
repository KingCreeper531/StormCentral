import sys; sys.path.insert(0,'scr'); sys.argv=['x','cv']
import season as SS, numpy as np
sys.argv=['x','cv']
from browser import *
g=dict(np.load('w/engine.npz')); hc=SS.HC['ifs']; ie=np.isin(rec,['nor','dmi','knmi','ifs']); bad=ie&((hc<=-999)|(np.abs(hc-el)>100)); print('places with IFS as stand-in',int(ie.sum()),'of them on a sea square or over 100 m off',int(bad.sum()),'| hc range',hc.min())
C=json.load(open('w/engine_coef.json')); R_=np.arange(10,232)
def rows2(v,D,clean):
    X=np.stack([s['F_'+v][R_,0][:,:,D],g['s_'+v][R_][:,:,D]],-1).copy(); y=s['O_'+v][R_][:,:,D]
    if clean: X[:,bad]=np.nan
    T=np.repeat((R_+D)[:,None],270,1); q=np.isfinite(X).all(-1)&np.isfinite(y)&(rec!='uk2')[None]; return X[q],y[q],T[q],np.repeat(rec[None],len(R_),0)[q]
for v in('hi','lo'):
    for D in(1,3,4,5,7):
        for clean in(False,True):
            X,y,T,rc=rows2(v,D,clean); p=cv(X,y,T,True); m=41+T; S=np.where(m<90,0,np.where(m<151,1,np.where(m<243,2,3))); k=C[f'{v}{D}']; pf=X[:,1]*k[0]+X[:,0]*k[1]+k[2]; a_=T>-1
            print(v,f'D{D}','clean ' if clean else 'before',f'n {len(y)} stand-in {np.abs(X[:,0]-y).mean():.2f} |',' '.join(f'{N[j]} {gain(p,X[:,0],y,T,S==j)}' for j in range(4)),'| all, weights from other weeks',gain(p,X[:,0],y,T,a_),'| numbers in the app',gain(pf,X[:,0],y,T,a_),'| only ICON places',gain(pf,X[:,0],y,T,np.isin(rc,['eu','d2'])))
