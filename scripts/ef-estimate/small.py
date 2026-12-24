# small model alone on the same held-out photos, and the learning curve (fit tornadoes only, cross-validated: held-out stays closed)
from pmodel import *;import sys
d,X=data(['dino']);f=d.fit.values;y=d.c.values;w=d.w.values;cl=np.bincount(y[f],w[f],5)/w[f].sum();sh=lambda s:{k:round(float(v),3) for k,v in s.items()}
if sys.argv[1]=='held':
    p=EF(.0007).fit(X[f],y[f],w[f]).predict(X[~f]);print('SMALL ALONE held out',sh(score(p,*rng(p,.25,.06),y[~f],w[~f],cl)))
