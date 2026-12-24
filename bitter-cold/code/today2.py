from today import *
F=np.load('data/today_fit.npy');RP=lambda tau:np.clip(tau/4,0,1)
def ab(kind,F,it=10):
    c=COL[kind];h,n,m,tau,o=F[:,c:c+5].T;s=np.isfinite(h+n+m+o);r=RP(tau)[s];A=np.c_[n[s],h[s],np.ones(s.sum())];A=np.c_[A*(1-r)[:,None],A*r[:,None]];y=o[s];w=np.ones(len(y));P=np.diag([1,1,1e-3]*2)
    for _ in range(it):c_=np.linalg.solve((A*w[:,None]).T@A+P,(A*w[:,None]).T@y);w=1/np.maximum(.5,abs(y-A@c_))
    return c_
def use(kind,F,w):
    c=COL[kind];h,n,m,tau,o=F[:,c:c+5].T;r=RP(tau);x=np.c_[n,h,np.ones(len(n))];v=(x@w[:3])*(1-r)+(x@w[3:])*r;return np.maximum(v,m) if kind!='lo' else np.minimum(v,m)
def rep(F,W):
    for kind in('hi','lo','wx','gx'):
        c=COL[kind];h,n,m,tau,o=F[:,c:c+5].T;old=OLD[kind];mx=old[0]*n+old[1]*h+old[2];v=use(kind,F,W[kind])
        for T,nm in((11,'about 6 AM'),(17,'about noon'),(23,'about 6 PM')):
            q=(F[:,1]==T);t=F[q];a,d=mae(t,(h-o)[q]);g=lambda x:boot(a-mae(t,(x-o)[q])[0],d)
            print(kind,nm,int(d.sum()),'app %.2f | Blend %.2f | shipped %.2f | NEW %.2f gain over app %.2f (%.2f..%.2f)'%(a.sum()/d.sum(),abs(n-o)[q][np.isfinite((n-o)[q])].mean(),abs(mx-o)[q][np.isfinite((mx-o)[q])].mean(),abs(v-o)[q][np.isfinite((v-o)[q])].mean(),*g(v)))
if __name__=='__main__':
    ev=F[F[:,0]%2==0];od=F[F[:,0]%2==1]
    for k in('hi','lo','wx','gx'):
        a,b=ab(k,ev),ab(k,od);c=COL[k];e=lambda X,w:np.nanmean(abs(use(k,X,w)-X[:,c+4]));s=lambda X:np.nanmean(abs(OLD[k][0]*X[:,c+1]+OLD[k][1]*X[:,c]+OLD[k][2]-X[:,c+4]))
        print(k,'crosswise on fit days: new %.3f shipped %.3f'%((e(od,a)+e(ev,b))/2,(s(od)+s(ev))/2),'past',np.round(ab(k,F)[:3],3),'ahead',np.round(ab(k,F)[3:],3))
    print('-- on the fit days themselves');rep(F,{k:ab(k,F) for k in COL})
