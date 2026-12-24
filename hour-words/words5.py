import sys;sys.path.insert(0,'code')
import numpy as np
for M in('fit','test'):
    X=np.load(f'data/words/{M}.npy');q,pop,hr,o,sn,fz=X[:,3]/25.4,X[:,6],X[:,7]/25.4,X[:,8],X[:,10],X[:,11]
    ok=np.isfinite(q+pop+o)&(pop>=20)&(sn<=0)&(fz<=0)&(o>=.01);print(M,'measured when wet, by the Blend amount (in): n, 10/25/50/75/90 pct, mean, within factor 2, within .05')
    for a,b in((.005,.015),(.015,.035),(.035,.065),(.065,.1),(.1,.15),(.15,.25),(.25,.4),(.4,2)):
        m=ok&(q>=a)&(q<b);y=o[m];f=q[m];print(f'  {a}-{b} n{m.sum()}',np.percentile(y,[10,25,50,75,90]).round(2),'mean %.2f'%y.mean(),'x2 %.0f%%'%(100*((y>=f/2)&(y<=f*2)).mean()),'.05 %.0f%%'%(100*(abs(y-f)<=.05).mean()))
from ev import *
P=[k for k in D if 'pd' in k or '_p_' in k or 'q' in k];print(P)
