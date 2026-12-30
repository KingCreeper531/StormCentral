import sys;sys.argv=['x','open']
from count import *
for w in(1,1.5,2): 
    for wd in(True,False):
        P=pairs(A,wind=wd,wide=w);print('wide',w,'wind' if wd else 'radar','cases',P.i.nunique(),'controls each',round(len(P)/max(1,P.i.nunique()),1))
B=A[A.case==0]
def X(A,cols,hinge=True):
    o=[np.ones(len(A))]
    for c in cols:
        x=A[c].values;o.append(x)
        if hinge: o+=[np.maximum(x-k,0) for k in(-12,-4,4)]
    return np.c_[tuple(o)]
g=B.block.values%5
for m in M:
    for nm,cols,h in(('linear',['h_w','r_w'],False),('bent',['h_w','r_w'],True),('bent, 4',['h_w','r_w','h_wq','r_wq'],True)):
        x=X(B,cols,h);y=B[m].values;e=np.empty(len(y))
        for f in range(5):
            t=g!=f;I=np.eye(x.shape[1])*1;I[0,0]=0;b=np.linalg.solve(x[t].T@x[t]+I,x[t].T@y[t]);e[~t]=y[~t]-x[~t]@b
        print(m,nm,'explained out of fold %.2f'%(1-e.var()/y.var()),'sd left %.1f dB'%e.std())
