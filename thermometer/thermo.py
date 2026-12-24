import sys;sys.path.insert(0,'code')
import json,numpy as np,gzip,os,datetime as dt,calendar,itertools,warnings;warnings.filterwarnings('ignore')
import pandas as pd
from scipy.spatial import cKDTree
from dense_days import DAYS
D=json.load(open('data/dense/st.json'));ids=sorted(D);IX={s:i for i,s in enumerate(ids)};N=len(ids)
la,lo,el=[np.array([D[i][k] for i in ids],float) for k in('lat','lon','elev')]
xyz=lambda a,b:6371*np.c_[np.cos(np.radians(a))*np.cos(np.radians(b)),np.cos(np.radians(a))*np.sin(np.radians(b)),np.sin(np.radians(a))]
TR=cKDTree(xyz(la,lo));K=24;DIST,NB=TR.query(xyz(la,lo),k=K+1);DIST=DIST[:,1:];NB=NB[:,1:]
# two ids for one airport aren't independent: ignore neighbours under 2 km
DZ=np.abs(el[NB]-el[:,None]);DIST=np.where(DIST<2,1e9,DIST)
LEADS=[0,1,2,3,4,6];RNG=np.random.default_rng(3);W=RNG.integers(0,10**9,(1000,80))
def boot(n,d):n,d=np.array(n,float),np.array(d,float);i=W[:,:len(n)]%len(n);s=n[i].sum(1)/d[i].sum(1);return n.sum()/d.sum(),*np.percentile(s,[5,95])
def load(c):
    d,h,s=c;w=dt.datetime(d.year,d.month,d.day,h,30);f=f'{w:%Y%m%d%H}'
    if not os.path.exists(f'data/dense/obs/{f}.csv.gz') or not os.path.exists(f'data/dense/fc/{f}.npz'):return
    V=np.load(f'data/dense/fc/{f}.npz')['v'];r=pd.read_csv(f'data/dense/obs/{f}.csv.gz',dtype={'station':str});r=r[r.tmpf.notna()&r.station.isin(IX)];i=r.station.map(IX).values;t=(pd.to_datetime(r.valid).values.astype('datetime64[s]').astype('i8')-calendar.timegm(w.timetuple()))/3600;o=r.tmpf.values
    def F(i,t):# mix at stations i, hours t from now (hour k of V is k-1.5 h... run is 1.5 h before now)
        x=np.clip(t+1.5-1,0,6.999);k=x.astype(int);q=x-k;wt=np.interp(t,[0,3,6,24],[.5,.3,.2,0]);g=lambda m:V[m,k,i]*(1-q)+V[m,k+1,i]*q;return wt*g(0)+(1-wt)*g(1),g(0)
    m=(t<=0)&(t>=-1);j=np.lexsort((t[m],i[m]));ii,tt,oo=i[m][j],t[m][j],o[m][j];last=np.r_[ii[1:]!=ii[:-1],True] if len(ii) else [];ii,tt,oo=ii[last],tt[last],oo[last]
    inn=np.full(N,np.nan);inn[ii]=oo-F(ii,np.maximum(tt,-.5))[0];age=np.full(N,np.nan);age[ii]=-tt
    T=np.full((len(LEADS),N),np.nan);M=T.copy();A=T.copy()
    for l,L in enumerate(LEADS):
        lo_,hi_=(.05,.6) if L==0 else (L-.35,L+.35);m=(t>lo_)&(t<=hi_);j=np.lexsort((abs(t[m]-(L or .3)),i[m]));a,b,c_=i[m][j],t[m][j],o[m][j];first=np.r_[True,a[1:]!=a[:-1]];a,b,c_=a[first],b[first],c_[first];T[l,a]=c_;x=F(a,b);M[l,a]=x[0];A[l,a]=x[1]
    return s,inn,age,T,M,A
def qc(inn):
    d=np.where((DIST<150)&(DZ<400),inn[NB],np.nan);med=np.nanmedian(d,1);n=np.isfinite(d).sum(1);bad=(abs(inn)>25)|((n>=3)&(abs(inn-med)>9));return np.where(bad,np.nan,inn),bad&np.isfinite(inn)
def corr(inn,R,H,lam,k=K,mx=1e8):
    d=inn[NB][:,:K];w=np.exp(-(DIST/R)**2-(DZ/H)**2)*(DIST<mx)*np.isfinite(d)
    if k<K:rk=np.argsort(np.argsort(-w,1),1);w=np.where(rk<k,w,0)
    return np.nansum(np.where(w>0,w*np.nan_to_num(d),0),1)/(w.sum(1)+lam),w
def score(S,fn,l):
    n0=[];n1=[];d=[]
    for s,inn,age,T,M,A in S:
        c=fn(inn);m=np.isfinite(T[l])&np.isfinite(M[l])&(abs(T[l]-M[l])<30);n0.append(abs(M[l]-T[l])[m].sum());n1.append(abs(M[l]+c-T[l])[m].sum());d.append(m.sum())
    n0,n1,d=map(np.array,(n0,n1,d));return n0.sum()/d.sum(),n1.sum()/d.sum(),boot(n0-n1,d),int(d.sum())
if __name__=='__main__':
    P=[x for x in map(load,DAYS) if x];Q=[(s,)+(qc(i)[0],)+tuple(r) for s,i,*r in P];O=[x for x in Q if x[0]!='new'];Z=[x for x in Q if x[0]=='new'];print(len(O),'choosing days',len(Z),'new days; thrown out by neighbours: %.2f%%'%(100*np.mean([qc(x[1])[1].sum()/np.isfinite(x[1]).sum() for x in P])),'| airports with a reading <1 h: %.0f'%np.mean([np.isfinite(x[1]).sum() for x in P]),'| nearest at median %.0f km'%np.median(DIST[:,0]))
    best=[]
    for R,H,lam in itertools.product((25,40,60,90,130),(75,150,300,600),(.1,.3,.6,1.)):best.append((score(O,lambda i:corr(i,R,H,lam)[0],0)[1],R,H,lam))
    best.sort();print('chosen on old days (error now, R km, H m, shrink):',[tuple(np.round(b,3)) for b in best[:4]]);_,R,H,lam=best[0]
    for k in(1,3,6):print('  only the best',k,'stations: %.3f'%score(O,lambda i:corr(i,R,H,lam,k)[0],0)[1])
    fade=[]
    for l,L in enumerate(LEADS):g=[(score(O,lambda i:a*corr(i,R,H,lam)[0],l)[1],a) for a in np.arange(0,1.21,.1)];fade.append(round(min(g)[1],1))
    print('best share of the correction at',LEADS,'h:',fade)
    for nm,X in(('OLD',O),('NEW',Z)):
        if not X:continue
        for l,L in enumerate(LEADS):b,a,g,n=score(X,lambda i:fade[l]*corr(i,R,H,lam)[0],l);print(nm,f'+{L} h' if L else 'now','held out n=%d: %.2f -> %.2f, gain %.2f (%.2f..%.2f) F'%(n,b,a,*g))
        own=score(X,lambda i:np.nan_to_num(np.where(np.isfinite(i),.9*i,0)),0);print('   at the airport itself, with its own reading: %.2f -> %.2f'%own[:2])
        for a,b_ in((0,15),(15,25),(25,40),(40,60),(60,100),(100,999)):
            sel=(np.where(DIST<1e8,DIST,np.inf).min(1)>=a)&(np.where(DIST<1e8,DIST,np.inf).min(1)<b_);Y=[(s,i,g,np.where(sel,T,np.nan),M,A) for s,i,g,T,M,A in X];r=score(Y,lambda i:corr(i,R,H,lam)[0],0) if sel.sum()>20 else None
            if r:print(f'   nearest airport {a}-{b_} km ({sel.sum()}): %.2f -> %.2f gain %.2f (%.2f..%.2f)'%(r[0],r[1],*r[2]))
