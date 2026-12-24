"""candidates on FIT, by left-out days (every 5th). usage: vcand.py"""
import sys;sys.path.insert(0,'code')
from vfit import *
from scipy.optimize import nnls
loadobs();R=load(FIT);ok=~HELD
ramp=lambda x,a,b:np.clip((x-a)/(b-a),0,1)
MEAS={'tpi10':DEP['tpi10'],'tpi25':DEP['tpi25'],'above10':DEP['above10']}
def terms(kind,W,P,m=None,sc=None,night=None):
    n=np.ones_like(W)
    if night:pw,ww=night;n=(1-ramp(P,*pw))*(1-ramp(W,*ww))
    if kind==1:return ((P<10)&(W<7)&W_)[...,None]*1.
    if kind in(2,3):
        x=MEAS[m];lo_,hi_=sc;d=np.clip((hi_-x)/(hi_-lo_),0,1) # 1 deep .. 0 high
        return (n*d)[...,None]
res=[]
for lead in(1,3):
    dd,F,W,P,O,F0=stack(R,lead);fold=np.arange(len(dd))%5
    for nh,FF in((0,F),(1,F0)):
        E=FF-O;E=np.where(abs(F-O)>25,np.nan,E);E[:,HELD]=np.nan;g=np.isfinite(E)
        # airports and mountain stations weigh the same in all
        wt=np.where(APT,1/ (g&APT).sum(),1/(g&~APT).sum());wt=wt/2
        def run(X):
            out=E.copy()
            if X is not None:
                for k in range(5):
                    tr=g&(fold!=k)[:,None];te=(fold==k)
                    # median-type fit by a scan of one amount
                    x=X[...,0];amt=np.arange(0,5.1,.25);L=[(np.abs(E-a*x)*wt)[tr].sum() for a in amt];a=amt[int(np.argmin(L))];out[te]=E[te]-a*x[te]
                L=[(np.abs(E-a*X[...,0])*wt)[g].sum() for a in np.arange(0,5.1,.25)];a=np.arange(0,5.1,.25)[int(np.argmin(L))]
            else:a=0
            return a,(np.abs(out)*wt)[g].sum(),np.abs(out[:,APT][g[:,APT]]).mean(),np.abs(out[:,~APT][g[:,~APT]]).mean()
        def add(n,X):r=run(X);res.append((lead,nh,n,*r))
        add('0 none',None);add('1 fixed W>900 dry calm',terms(1,W,P))
        N=[None]+[((p0,p1),(w0,w1)) for p0,p1 in((0,40),(10,50),(20,80)) for w0,w1 in((3,9),(4,12),(6,16))]
        for m,scs in(('tpi10',((-60,30),(-30,10),(-150,30),(-100,0),(-30,60))),('tpi25',((-200,0),(-100,50),(-400,0))),('above10',((10,60),(0,100),(20,200)))):
            for sc in scs:
                for nt in N:add(f'{"2" if nt is None else "3"} {m} {sc} {nt}',terms(3,W,P,m,sc,nt))
import collections
T=collections.defaultdict(dict)
for l,nh,n,a,s,x,y in res:T[nh,n][l]=(a,s,x,y)
print('no-height-move? | candidate | amount d1 d3 | score both | d1 airports/mountain | d3')
for (nh,n),v in sorted(T.items(),key=lambda kv:kv[1][1][1]+kv[1][3][1])[:22]+[((q,'0 none'),T[q,'0 none']) for q in(0,1)]+[((q,'1 fixed W>900 dry calm'),T[q,'1 fixed W>900 dry calm']) for q in(0,1)]:
    print(nh,n.ljust(48),v[1][0],v[3][0],'%.3f'%((v[1][1]+v[3][1])/2),'%.3f %.3f | %.3f %.3f'%(v[1][2],v[1][3],v[3][2],v[3][3]))
for q in(0,1):
    for m in('2 tpi10','3 tpi10','2 tpi25','3 tpi25','2 above','3 above'):
        b=min(((v[1][1]+v[3][1])/2,n) for (nh,n),v in T.items() if nh==q and n.startswith(m));print(q,m,'%.3f'%b[0],b[1])
