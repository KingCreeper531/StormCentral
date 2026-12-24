"""what a phone can afford: (a) only readings, moved by height, against the mix at the place; (b) with the forecast at the k nearest stations too"""
from thermo import *
import concurrent.futures as cf
def allin(nb,w,val,lam):
    w=np.where(np.isfinite(val),w,0);return np.nansum(np.where(w>0,w*np.nan_to_num(val),0),1)/(w.sum(1)+lam)
if __name__=='__main__':
    with cf.ProcessPoolExecutor(3) as ex:P=[x for x in ex.map(load,DAYS) if x]
    Q=[]
    for s,inn,age,T,M,A in P:Q.append((s,qc(inn)[0],age,T,M,A))
    # mix now at each station: forecast at time 0.3 h is close to M[0]; reading = innovation + mix there
    def mk(R,H,lam,k,lapse):
        def fn(x):
            s,i,age,T,M,A=x;ob=i+M[0];d=ob[NB]+lapse*(el[NB]-el[:,None])*1.8/1000-M[0][:,None];d=np.where(abs(d)<25,d,np.nan)
            w=np.exp(-(DIST/R)**2-(DZ/H)**2)*np.isfinite(d);rk=np.argsort(np.argsort(-w,1),1);w=np.where(rk<k,w,0);return allin(NB,w,d,lam)
        return fn
    def sc(X,fn,l=0,a=1):
        n0=[];n1=[];d=[]
        for x in X:
            c=a*fn(x);T,M=x[3][l],x[4][l];m=np.isfinite(T)&np.isfinite(M)&np.isfinite(c)&(abs(T-M)<30);n0.append(abs(M-T)[m].sum());n1.append(abs(M+c-T)[m].sum());d.append(m.sum())
        n0,n1,d=map(np.array,(n0,n1,d));return n0.sum()/d.sum(),n1.sum()/d.sum(),boot(n0-n1,d)
    O=[x for x in Q if x[0]!='new'];Z=[x for x in Q if x[0]=='new'];O2=O[::3];best=[]
    for R,H,lam,lp in itertools.product((15,25,40,60),(75,150,300),(.3,1,2.),(0,6.5)):best.append((sc(O2,mk(R,H,lam,24,lp))[1],R,H,lam,lp))
    best.sort();print('readings only, best on old:',best[:3])
    b=best[0][1:];
    for nm,X in(('OLD',O),('NEW',Z)):
        r=sc(X,mk(b[0],b[1],b[2],24,b[3]));print(nm,'readings only: %.2f -> %.2f'%r[:2],'gain %.2f (%.2f..%.2f)'%r[2])
        for k in(2,3,4,6,10):r=sc(X,lambda x:corr(x[1],90,300,.6,k)[0]);print(nm,'with forecast at',k,'stations: %.2f -> %.2f'%r[:2],'gain %.2f (%.2f..%.2f)'%r[2])
