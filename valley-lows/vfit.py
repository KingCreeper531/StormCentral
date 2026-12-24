"""FIT only (TEST needs --test and is opened once)"""
import sys;sys.path.insert(0,'code')
import json,csv,glob,hashlib,numpy as np,datetime as dt,zoneinfo,re
from vdays import FIT,TEST
from vfc import FS,PS,ids as aid,D as AS
XS=json.load(open('data/valley/extra.json'));xid=sorted(XS);ids=aid+xid;ST={**AS,**XS};NAp=len(aid);APT=np.arange(len(ids))<NAp
la=np.array([ST[i]['lat'] for i in ids]);lo=np.array([ST[i]['lon'] for i in ids]);el=np.array([ST[i]['elev'] for i in ids],float)
Z=np.load('data/valley/depth.npz');Y=np.load('data/valley/xdepth.npz');DEP={k:np.r_[Z[k],Y[k]] for k in Z.files};NH=np.r_[np.load('data/dense/grid.npz')['nh'],np.load('data/valley/xgrid.npz')['nh']]
HELD=np.array([hashlib.md5(i.encode()).digest()[0]%2==1 for i in ids])
IX={s:k for k,s in enumerate(ids)};OBS={}
def loadobs():
    G=np.load('data/valley/ghcn/obs.npz')['v'][:,1]
    for a,i in enumerate(xid):
        for k in np.where(np.isfinite(G[a]))[0]:OBS[IX[i],(dt.date(2024,12,1)+dt.timedelta(int(k))).isoformat()]=float(G[a,k])
    V=np.load('data/valley/usw.npz')['v']
    for a,k in zip(*np.where(np.isfinite(V))):OBS[int(a),(dt.date(2024,12,1)+dt.timedelta(int(k))).isoformat()]=float(V[a,k])
    for f in glob.glob('data/valley/obs/*.csv'):
        for r in csv.DictReader(open(f)):
            if r['station'] in IX and r['min_temp_f']:
                try:OBS[IX[r['station']],r['day']]=float(r['min_temp_f'])
                except ValueError:pass
off=np.where(lo>-87,5,np.where(lo>-101.5,6,np.where(lo>-114.5,7,8))) # standard-time offset, near enough: the night's middle decides
c=[re.findall(r'low: temp\(([^)]*)\), wind',open('/home/user/StormCentral/src/lib/us-mix.ts').read())]
S_=[tuple(map(float,x.split(','))) for x in c[0]]
def load(days):
    R=[]
    for d in days:
        v=np.concatenate([np.load(f'data/valley/{q}/{d:%Y%m%d}.npz')['v'] for q in('fc','xfc')],2);t=(v[0]-273.15)*1.8+32;w=v[1]*2.23694;p=v[2]
        for lead in(1,3):
            day=d+dt.timedelta(lead);base=13+0
            hrs=np.array(FS)+13-24*lead # UTC hour relative to 00Z of the target date
            A=np.full(len(ids),np.nan);W=A.copy();P=A.copy()
            for o in(5,6,7,8):
                m=off==o;k=[i for i,h in enumerate(hrs) if o<=h<=24+o]
                A[m]=np.nanmin(t[k][:,m],0);n=[i for i,h in enumerate(hrs) if o<=h<=o+9];W[m]=np.nanmean(w[n][:,m],0)
                q=[i for i,h in enumerate(hrs) if FS[i] in PS and o<h<=o+14];P[m]=np.nanmax(p[q][:,m],0)
            a,_,b=S_[0 if lead==1 else 2];ob=np.array([OBS.get((i,day.isoformat()),np.nan) for i in range(len(ids))])
            h=.0065*(NH-el)*1.8;R.append((d,lead,a*(A+h)+b,W,P,ob,a*A+b))
    return R
def stack(R,lead):
    q=[r for r in R if r[1]==lead];return [r[0] for r in q],*[np.array([r[k] for r in q]) for k in(2,3,4,5,6)]
RNG=np.random.default_rng(1);B=RNG.integers(0,10**9,(1000,200))
def boot(n,d):
    ok=d>0;n,d=n[ok],d[ok];i=B[:,:len(n)]%len(n);s=n[i].sum(1)/d[i].sum(1);return n.sum()/d.sum(),*np.percentile(s,[5,95])
W_=(lo<-100)&(el>900)
if __name__=='__main__':
    loadobs();FD=[d for d in FIT if __import__('os').path.exists(f'data/valley/xfc/{d:%Y%m%d}.npz')];R=load(FD);print('days',len(FD))
    print('held out',HELD.sum(),'of',len(ids))
    for lead in(1,3):
        dd,F,W,P,O,F0=stack(R,lead);E=F-O;E[abs(E)>25]=np.nan;E[:,HELD]=np.nan;dry=(P<10);calm=W<7
        print(f'\nlead {lead}: n {np.isfinite(E).sum()} miss {np.nanmean(abs(E)):.2f} lean {np.nanmean(E):+.2f}; median night wind {np.nanmedian(W):.1f}')
        E0=np.where(np.isfinite(E),F0-O,np.nan)
        def sh(t,m):
            m=m&np.isfinite(E)
            if m.sum()>150:
                x=boot(np.where(m,E,0).sum(1),m.sum(1));print(f'  {t:44} n {m.sum():6} miss {abs(E[m]).mean():.2f} lean {x[0]:+.2f} ({x[1]:+.2f}..{x[2]:+.2f}) | no height move miss {abs(E0[m]).mean():.2f} lean {E0[m].mean():+.2f}')
        A=np.ones_like(E,bool);sh('airports',A&APT);sh('mountain stations',A&~APT);sh('SNOTEL',A&np.array([i[:3]=='USS' for i in ids]));dh=el-NH
        for a,b in((-9999,-200),(-200,-100),(-100,-50),(-50,50),(50,100),(100,200),(200,9999)):sh(f'place vs grid {a}..{b}',A&(dh>a)&(dh<=b));sh(f'  dry calm',dry&calm&(dh>a)&(dh<=b));sh(f'  windy or wet',~(dry&calm)&(dh>a)&(dh<=b))
        sh('West >900',A&W_);sh('West >900 dry calm',dry&calm&W_);sh('elsewhere dry calm',dry&calm&~W_);sh('West <900 dry calm',dry&calm&(lo<-100)&(el<=900));sh('West >900 other nights',~(dry&calm)&W_)
        for k,ed in(('tpi10',(-999,-150,-60,-25,-8,5,30,999)),('tpi25',(-999,-350,-200,-100,-50,-20,0,50,999)),('above10',(-9,3,8,15,30,60,100,999))):
            for a,b in zip(ed,ed[1:]):sh(f'dry calm {k} {a}..{b}  W>900',dry&calm&W_&(DEP[k]>a)&(DEP[k]<=b))
            for a,b in zip(ed,ed[1:]):sh(f'dry calm {k} {a}..{b}  elsewhere',dry&calm&~W_&(DEP[k]>a)&(DEP[k]<=b))
        for a,b in((0,3),(3,5),(5,7),(7,10),(10,15),(15,60)):sh(f'dry wind {a}-{b} W>900',dry&W_&(W>a)&(W<=b))
