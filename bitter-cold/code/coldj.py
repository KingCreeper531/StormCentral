import sys
from today2 import *
import today
from cdays import *
from coldlow import parts
def tab(days):
    P=[]
    import concurrent.futures as cf
    with cf.ProcessPoolExecutor(3) as ex:
        for k,r in enumerate(ex.map(today.rows,days)):
            if len(r):P.append(np.c_[np.full(len(r),k),np.array(r)])
    return np.vstack(P)
def sel(F,how):
    h,n,m,tau,o,raw,add=parts(F);ok=np.isfinite(raw+o+m+F[:,7]);return ok&((F[:,7]<=20) if how=='hi' else (raw<10))
def cand(F):
    h,n,m,tau,o,raw,add=parts(F);D={'as shipped':np.minimum(raw+add,m),'best match':h,'none taken off':np.minimum(raw,m)}
    for lo in(-20,-10,0,10):
        for hi in(10,20,32):
            if hi>lo:D[f'fade {hi}..{lo}']=np.minimum(raw+add*np.clip((raw-lo)/(hi-lo),0,1),m)
    return D
def show(F,how,names=None):
    q=sel(F,how);t=F[q];o=F[:,12];D=cand(F);b,d=mae(t,(D['as shipped']-o)[q]);R=[]
    for k,v in D.items():
        if names and k not in names:continue
        e,_=mae(t,(v-o)[q]);R.append((e.sum()/d.sum(),k,(v-o)[q].mean(),boot(b-e,d)))
    print('  ',{'hi':'measured high<=20','lo':'forecast low<10'}[how],'n',q.sum(),'days',int((d>0).sum()));
    for x in sorted(R):print('     %-16s off %.2f bias %+.2f  gain over shipped %.2f (%.2f..%.2f)'%(x[1],x[0],x[2],*x[3]))
if __name__=='__main__':
    if sys.argv[1]=='choose':
        F=tab(CHOOSE);np.save('data/cold_choose.npy',F);print('CHOOSE',len(set(F[:,0])));show(F,'hi');show(F,'lo')
    if sys.argv[1]=='judge':
        F=tab(JUDGE);np.save('data/cold_judge.npy',F);print('JUDGE',len(set(F[:,0])));show(F,'hi',sys.argv[2:]);show(F,'lo',sys.argv[2:])
