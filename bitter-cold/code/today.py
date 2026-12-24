import sys;sys.path.insert(0,'code')
import json,os,numpy as np,datetime as dt,zoneinfo,calendar,warnings;warnings.filterwarnings('ignore')
from tdays import FIT,TEST
ST=json.load(open('data/stations.json'));ids=sorted(ST);G=dict(np.load('data/grid.npz'));TR=dict(np.load('data/truth.npz'));D0=dt.date(2024,12,1);TT0=calendar.timegm((2024,12,1,0,0,0))
el=np.array([ST[i]['elev'] for i in ids]);Z=[zoneinfo.ZoneInfo(ST[i]['tz']) for i in ids];MPH=2.23694;H=lambda n:dt.timedelta(hours=n)
RNG=np.random.default_rng(5);W=RNG.integers(0,10**9,(1000,120))
def boot(n,d):n,d=np.array(n,float),np.array(d,float);k=d>0;n,d=n[k],d[k];i=W[:,:len(n)]%len(n);s=n[i].sum(1)/d[i].sum(1);return n.sum()/d.sum(),*np.percentile(s,[5,95])
SH=lambda l:np.interp(l,[0,3,6,24],[.5,.3,.2,0])
def rows(d):
    """per issue time and station: extremes of today in both sources, in the hours as mixed, hours ahead of them, and what was measured"""
    p=f'data/today/{d}.npz'
    if not os.path.exists(p):return []
    z=np.load(p);K=set(z.files);B=dt.datetime(d.year,d.month,d.day);R=[];C={}
    def val(m,r,f,v):
        k=f'{m}|{r:%Y%m%d%H}|{f}|{v}'
        if k not in C:C[k]=z[k] if k in K else np.full(len(ids),np.nan,'f4')
        return C[k]
    for T in(11,17,23):
        S={}
        for m in'hn':
            A=np.full((4,33,len(ids)),np.nan)
            for h in range(4,33):
                if h<=T:r,f=B+H(h-1),1
                else:
                    r=B+H(T-1) if m=='n' else B+H(T-2);f=int((B+H(h)-r).total_seconds()//3600)
                    if m=='h' and f>18:r=B+H((T-2)//6*6);f=int((B+H(h)-r).total_seconds()//3600)
                t=val(m,r,f,'t');A[0,h]=(t-273.15+.0065*(G['hrrr_h' if m=='h' else 'nbm_h']-el))*1.8+32
                A[1,h]=np.hypot(val(m,r,f,'u'),val(m,r,f,'v'))*MPH if m=='h' else val(m,r,f,'u')*MPH;A[2,h]=val(m,r,f,'g')*MPH
            S[m]=A
        l=np.arange(33)-T;w=SH(np.maximum(0,l))[:,None];M=[w*S['h'][0]+(1-w)*S['n'][0]]+[np.where(True,.3*S['h'][k]+.7*S['n'][k],0) for k in(1,2)]
        for i in range(len(ids)):
            loc=(B+H(T)).replace(tzinfo=dt.timezone.utc).astimezone(Z[i]).date();a=int((dt.datetime(loc.year,loc.month,loc.day,tzinfo=Z[i]).timestamp()-B.replace(tzinfo=dt.timezone.utc).timestamp())//3600);q=loc+dt.timedelta(1);b=int((dt.datetime(q.year,q.month,q.day,tzinfo=Z[i]).timestamp()-B.replace(tzinfo=dt.timezone.utc).timestamp())//3600);a=max(a,4)
            if b>33 or not np.isfinite(M[0][a:b,i]).all() or not np.isfinite(S['h'][0][a:b,i]).all():continue
            di=(loc-D0).days;o=TR['day'][i,:2,di] if di<TR['day'].shape[2] else [np.nan]*2;oh=int((calendar.timegm(B.timetuple())-TT0)//3600);x=[T,i]
            for ob,mx in((o[0],1),(o[1],0)):
                f=np.max if mx else np.min;arg=np.argmax if mx else np.argmin;x+=[f(S['h'][0][a:b,i]),f(S['n'][0][a:b,i]),f(M[0][a:b,i]),a+int(arg(M[0][a:b,i]))-T,ob]
            for k,key in((1,'w'),(2,'g')):
                g=TR[key][i,oh+a:oh+b];hk=S['h'][k][a:b,i];nk=S['n'][k][a:b,i];ok=np.isfinite(hk).all() and np.isfinite(nk).all() and np.isfinite(g).sum()>=20
                x+=[hk.max(),nk.max(),M[k][a:b,i].max(),a+int(np.argmax(M[k][a:b,i]))-T,np.nanmax(g)] if ok else [np.nan]*5
            R.append(x)
    return R
def table(days):
    import concurrent.futures as cf
    with cf.ProcessPoolExecutor(3) as ex:P=[(k,np.array(r)) for k,r in enumerate(ex.map(rows,days)) if len(r)]
    return np.vstack([np.c_[np.full(len(r),k),r] for k,r in P])
COL={'hi':3,'lo':8,'wx':13,'gx':18};OLD={'hi':(.776,.223,1.706),'lo':(1.02,0,-2.567),'wx':(.657,.37,2.647),'gx':(.802,.462,-2.506)}
BK=[(-99,0),(1,4),(5,9),(10,15),(16,40)]
def fitw(X,y,w0=None):
    A=np.c_[X,np.ones(len(X))];w=np.ones(len(y))
    for _ in range(10):c=np.linalg.solve((A*w[:,None]).T@A+np.diag([1,1,1e-3]),(A*w[:,None]).T@y);w=1/np.maximum(.5,abs(y-A@c))
    return c
def mae(t,e):
    m=np.isfinite(e);k=t[m,0].astype(int);n=np.bincount(k,abs(e[m]),130);d=np.bincount(k,minlength=130);return n,d
if __name__=='__main__':
    F=table(FIT);np.save('data/today_fit.npy',F);print('fit days',len(set(F[:,0])),'rows',len(F))
    for kind,c in COL.items():
        h,n,m,tau,o=F[:,c:c+5].T;s=np.isfinite(h+n+m+o);old=OLD[kind];mx=old[0]*n+old[1]*h+old[2]
        print('==',kind)
        for a,b in BK:
            q=s&(tau>=a)&(tau<=b)
            if q.sum()<150:print(f' {a}..{b} h ahead: {q.sum()} rows');continue
            w=fitw(np.c_[n[q],h[q]],o[q]);print(f' extreme {a}..{b} h ahead n={q.sum()}: app {abs(h-o)[q].mean():.2f} Blend {abs(n-o)[q].mean():.2f} hours mixed {abs(m-o)[q].mean():.2f} shipped {abs(mx-o)[q].mean():.2f} refit {abs(w[0]*n+w[1]*h+w[2]-o)[q].mean():.2f} | Blend {w[0]:.2f} app {w[1]:.2f} add {w[2]:+.2f} | bias app {(h-o)[q].mean():+.2f} Blend {(n-o)[q].mean():+.2f}')
