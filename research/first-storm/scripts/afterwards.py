"""Afterwards, open days only: unknown front maps left out, and how often the storm wets its own place. usage: afterwards.py"""
import sys; import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.argv = ['analyze.py', 'open']
from analyze import *
from analyze import E,F
import json,collections
# did today's storm wet its own place? (rain map of the storm's own day, class 2 = 5 mm+)
T=np.full(ii,-1,np.int8)
for d in np.unique(E['day']):
    x=cached(shift_day(str(d),1)); u=E['day']==d
    if x is not None: T[u]=x[0][E['i'][u],E['j'][u]]
np.save(RAW+'/today_c.npy',T)
ok=CALM&(T[:,0]>=0); a=(T[ok]==2); u,k=np.unique(E['block'][ok],return_inverse=True); w=np.random.default_rng(1).multinomial(len(u),np.ones(len(u))/len(u),1000); N=np.bincount(k)
for n,v in (('storm place',a[:,0]),('rivals',a[:,1:].mean(1))): B=(w@np.bincount(k,v))/(w@N); print(n,'5 mm+ on the storm day %.3f (%.3f to %.3f)'%(v.mean(),*np.quantile(B,[.025,.975])))
print('any rain >=1 mm:',(T[ok][:,0]>0).mean(),(T[ok][:,1:]>0).mean())
print('front unknown',np.isnan(F['front']).sum(),'in main group',(np.isnan(F['front'])&CALM).sum()); K=np.isfinite(F['front'])
print('share with front near among known',(F['front'][K]<=300).mean())
R={'1':trio('IDEA 1, unknown fronts left out',CALM&K,False,0),'2':trio('IDEA 2, unknown fronts left out',CALM&K,True,3)}
W=E['lo'][:,0]<-97
D={t:(both([t],False,0,CALM&K&W),both([t],False,0,CALM&K&~W)) for t in('yes_','tom_')}; y,m=((D[t][0][0]-D[t][1][0],D[t][0][1]-D[t][1][1]) for t in('yes_','tom_'))
R['3']=say('west/east main, unknown left out',y[0]-m[0],y[1]-m[1]); R['4']=cv(CALM&K,'yes_',W); json.dump(R,open(RAW+'/fixed_fronts.json','w'),indent=1)
miss=sorted(set(E['day'][np.isnan(F['front'])])); print('days without front maps',len(miss),miss)
