"""a range from the amount alone: straight 10% and 90% lines, fitted on CHOOSE of set A"""
from sscore import *
import json
from scipy.optimize import linprog
def qr(x,y,t):
    n=len(x);A=np.c_[x,np.ones(n),np.eye(n),-np.eye(n)];c=np.r_[0,0,t*np.ones(n),(1-t)*np.ones(n)]
    from scipy.sparse import csr_matrix,hstack,identity
    A=hstack([csr_matrix(np.c_[x,np.ones(n)]),identity(n),-identity(n)]).tocsc();r=linprog(c,A_eq=A,b_eq=y,bounds=[(None,None)]*2+[(0,None)]*(2*n),method='highs');return r.x[:2]
def amount(g):return .7*g('m')+.3*g('om')
def rep(w,which,L):
    S,o,g=frame(w,which);A=np.maximum(o,0);x=amount(g)
    for l,nm in((0,'tomorrow'),(1,'day after')):
        a=x[:,l];y=A[:,l];ok=np.isfinite(a+y);lo=np.maximum(0,L[l][0][0]*a+L[l][0][1]);hi=L[l][1][0]*a+L[l][1][1]
        for t,c in(('0.5-1',(a>=.5)&(a<1)),('1-3',(a>=1)&(a<3)),('3-6',(a>=3)&(a<6)),('6-10',(a>=6)&(a<10)),('10+',a>=10)):
            q=ok&c
            if q.sum()>=8:print(f'  {w} {which} {nm} says {t}: n={q.sum()} range {lo[q].mean():.1f}-{hi[q].mean():.1f}, inside {100*((y>=lo-.05)&(y<=hi+.05))[q].mean():.0f}% below {100*(y<lo-.05)[q].mean():.0f}% above {100*(y>hi+.05)[q].mean():.0f}% | measured mean {y[q].mean():.1f} median {np.median(y[q]):.1f} | none {100*(y<.1)[q].mean():.0f}%')
if __name__=='__main__':
    if sys.argv[1]=='fit':
        S,o,g=frame('A','choose');x=amount(g);L=[]
        for l in(0,1):
            a=x[:,l];y=np.maximum(o[:,l],0);q=np.isfinite(a+y)&(a>=.5);L.append([[float(v) for v in np.round(qr(a[q],y[q],t),3)] for t in(.1,.9)]);print('lead',l+1,q.sum(),L[-1])
        json.dump(L,open('data/snow/range.json','w'));rep('A','choose',L);rep('B','choose',L)
    else:
        L=json.load(open('data/snow/range.json'));rep('A','prove',L);rep('B','prove',L)
