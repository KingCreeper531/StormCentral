# python3 count.py open            all eight measures on the days to choose on
# python3 count.py count MEASURE   the one count
import sys,json,numpy as np,pandas as pd
which=sys.argv[1]
Q=pd.read_pickle('Q.pkl');F=pd.DataFrame([json.loads(l) for l in open(f'F-{which}.jsonl')]).set_index('i')
A=Q.join(F,how='inner')
print('asked',A.groupby('case').size().to_dict(),'no recording',A[A.err.notna()].groupby('case').size().to_dict() if 'err' in A else 0)
if 'err' in A: A=A[A.err.isna()]
full=(A.h_n>=.9)&(A.r_n>=.8);clip=A.peak*A.scale>=8.3e6
print('gaps',int((~full).sum()),'clipped',A[clip].groupby('case').size().to_dict())
A=A[full&~clip].copy()
M={}
for z in'ab':
    for p in('h','p3'):
        M[f'{z}_{p}_level']=A[f'{p}_{z}q'];M[f'{z}_{p}_change']=A[f'{p}_{z}q']-A[f'r_{z}q']
for k,v in M.items(): A[k]=v
c75=lambda s:np.minimum(s,75)
A['c1']=c75(A.d1);A['c3']=c75(A.d3)
RADAR=dict(dist=6,rank=2,rv=8,llrot=12,rrange=25,c1=25,c3=15)
def pairs(A,wind=True,ctl=None,cas=None,wide=1.):
    cal=dict(RADAR);
    if wind: cal|=dict(h_w=3,r_w=5)
    a=A[(A.case==1)&(cas if cas is not None else True)];b=A[(A.case==0)&(ctl if ctl is not None else True)]
    cols=list(cal);w=np.array([cal[c]*wide for c in cols]);X=b[cols].values/w;out=[]
    for i,x in zip(a.index,a[cols].values/w):
        d=abs(X-x);ok=np.flatnonzero((d<=1).all(1));ok=ok[np.argsort((d[ok]**2).sum(1))][:4]
        out+=[(i,b.index[j],1/len(ok)) for j in ok]
    return pd.DataFrame(out,columns=['i','j','w'])
def auc(A,P,m,n=2000,seed=1):
    v=A[m];x=v.loc[P.i].values;y=v.loc[P.j].values;s=(x>y)+.5*(x==y);w=P.w.values
    bl=A.block;u,inv=np.unique(np.r_[bl.loc[P.i].values,bl.loc[P.j].values],return_inverse=True);bi,bj=inv[:len(P)],inv[len(P):]
    r=np.random.default_rng(seed);o=[]
    for _ in range(n):
        c=np.bincount(r.integers(0,len(u),len(u)),minlength=len(u));q=w*c[bi]*np.where(bi==bj,1,c[bj]);o.append((q*s).sum()/q.sum())
    return 100*(w*s).sum()/w.sum(),*(100*np.percentile(o,[2.5,97.5]))
def show(t,A,P,m,**k):
    if len(P)<20: print(f'{t:46s} too few');return
    print(f'{t:46s} {m:14s} %5.1f [%.1f,%.1f]'%auc(A,P,m,**k),'cases',P.i.nunique(),'days',A.day.loc[P.i].nunique(),'controls',P.j.nunique())
over=(A[['dist','d1','d2','d3']].min(axis=1)<20)
if __name__=='__main__':
    P=pairs(A);N=pairs(A,wind=False);print('cases usable',int((A.case==1).sum()),'with a matched control',P.i.nunique())
    ms=list(M) if which=='open' else [sys.argv[2]]
    for m in ms:
        show('matched on radar only',A,N,m);show('matched on radar and wind',A,P,m)
    print('-- the match itself (should be near 50)')
    for m in list(RADAR)+['h_w','r_w']: show('balance',A,P,m,n=300)
    if which=='count':
        m=ms[0];z,p,k=m.split('_')
        print('-- told beside it, not for the bar')
        show('no storm within 20 km of the microphone',A,pairs(A,cas=~over,ctl=~over),m)
        show('storm within 20 km',A,pairs(A,cas=over,ctl=over),m)
        show('controls with a hail or wind report',A,pairs(A,ctl=A.rep),m)
        show('EF1 and stronger',A,pairs(A,cas=A.mag>=1),m);show('EF2 and stronger',A,pairs(A,cas=A.mag>=2),m)
        for l,h in((0,15),(15,30),(30,50)): show(f'{l} to {h} km',A,pairs(A,cas=(A.dist>=l)&(A.dist<h)),m)
        for q,t in(('p1','30 to 20'),('p2','20 to 10'),('p3','10 to 0')):
            A['x']=A[f'{q}_{z}q']-(A[f'r_{z}q'] if k=='change' else 0);show(f'{t} minutes before',A,P,'x')
        A['x']=A[f'u{p}_{z}q']-(A[f'ur_{z}q'] if k=='change' else 0);show('by arrival, no travel time',A,P,'x')
        for m2 in M:
            if m2!=m: show('the other measures',A,P,m2)
