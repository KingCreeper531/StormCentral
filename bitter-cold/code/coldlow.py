from today2 import *
FT=np.load('data/today_fit.npy');A_=dict(b=(.576,.45,-2.25),a=(.895,.106,-1.808))
def parts(F):
    h,n,m,tau,o=F[:,8:13].T;r=np.clip(tau/4,0,1);raw=(A_['b'][0]*n+A_['b'][1]*h)*(1-r)+(A_['a'][0]*n+A_['a'][1]*h)*r;add=A_['b'][2]*(1-r)+A_['a'][2]*r;return h,n,m,tau,o,raw,add
def need(F,tag):
    h,n,m,tau,o,raw,add=parts(F);ok=np.isfinite(raw+o+m);print(tag,'addition really needed (now about -2), by raw low; and what the floor (lowest mixed hour) leaves')
    for a,b in((-40,0),(0,10),(10,20),(20,32),(32,45),(45,60),(60,90)):
        q=ok&(raw>=a)&(raw<b);t=F[q,0].astype(int)
        if q.sum()<10:print(f'  {a}..{b}',q.sum());continue
        d=np.bincount(t,minlength=130);v=np.minimum(raw+add,m)
        print(f'  {a:3}..{b:3} n={q.sum():5} days={(d>0).sum():2} need %+.2f (%+.2f..%+.2f)'%boot(np.bincount(t,(o-raw)[q],130),d),'| off: app %.2f Blend %.2f now %.2f (bias %+.2f) lowest hour %.2f (bias %+.2f)'%(abs(h-o)[q].mean(),abs(n-o)[q].mean(),abs(v-o)[q].mean(),(v-o)[q].mean(),abs(m-o)[q].mean(),(m-o)[q].mean()))
if __name__=='__main__':
    need(FT,'FIT')
    h,n,m,tau,o,raw,add=parts(FT);ok=np.isfinite(raw+o+m);C=ok&(raw<40);t=FT[C];b0,d=mae(t,(np.minimum(raw+add,m)-o)[C]);print('cold cases raw<40',C.sum(),'days',(d>0).sum(),'as now %.3f'%(b0.sum()/d.sum()))
    R=[]
    for lo in(-10,0,10,20):
        for hi in(20,25,32,40):
            if hi<=lo:continue
            v=np.minimum(raw+add*np.clip((raw-lo)/(hi-lo),0,1),m);e,_=mae(t,(v-o)[C]);R.append((e.sum()/d.sum(),lo,hi,e))
    R.sort(key=lambda x:x[0])
    for x in R[:6]:print('  fade %d..%d: %.3f'%(x[1],x[2],x[0]),'gain %.2f (%.2f..%.2f)'%boot(b0-x[3],d))
