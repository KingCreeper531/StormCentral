"""data/snow/built.npz: [day, lead(2), place] in inches. set A: CLI places, 06Z-06Z against midnight-midnight. set B: observers who read 5-9 AM, 12Z-12Z against the morning after"""
import sys;sys.path.insert(0,'code')
import numpy as np,json,gzip,os,datetime as dt,glob
Z=np.load('data/snow/sites.npz',allow_pickle=True);ids=[str(x) for x in Z['ids']];IX={s:i for i,s in enumerate(ids)};N=len(ids);cli=Z['cli']
D=sorted(dt.date.fromisoformat(os.path.basename(f)[:-4]) for f in glob.glob('data/snow/fc/*.npz') if 'tmp' not in f);DX={d:k for k,d in enumerate(D)}
IN=39.3701;mm=1/25.4
def tr(v):
    if v in(None,'M'):return np.nan
    if v=='T':return .01
    v=float(v);return .01 if 0<v<.05 else v
OA={};
for f in glob.glob('data/snow/cli/*.json'):
    d=dt.date.fromisoformat(os.path.basename(f)[:-5]);a=np.full(N,np.nan,'f4')
    for s,_,_,sn,*_ in json.load(open(f)):
        if s in IX:a[IX[s]]=tr(sn)
    OA[d]=a
OB={}
for y in(2024,2025,2026):
    for l in gzip.open(f'data/snow/ghcn/{y}.snow.gz','rt'):
        p=l.rstrip('\n').split(',')
        if p[0] not in IX or p[5]:continue
        t=p[7]
        if not('0500'<=t<='0900'):continue
        d=dt.date(int(p[1][:4]),int(p[1][4:6]),int(p[1][6:]));a=OB.get(d)
        if a is None:a=OB[d]=np.full(N,np.nan,'f4')
        a[IX[p[0]]]=.01 if p[4]=='T' else float(p[3])/254*10
K=['p5','p10','p25','p50','p75','p90','p95','m','c0.1','c1','c4','c6'];out={}
def arr():return np.full((len(D),2,N),np.nan,'f4')
for w in'AB':
    for k in K+['om','hr','ob']:out[w+k]=arr()
for k,d in enumerate(D):
    z=np.load(f'data/snow/fc/{d}.npz');g=lambda n:z[n] if n in z.files else np.full(N,np.nan,'f4')
    # GFS: water per 3 h x frozen share x .7
    inc={}
    G_=lambda a,b:sum(inc[f] for f in range(a+3,b+1,3))
    h=lambda a,b,v,c:np.maximum(0,g(f'h{b}{v}')-g(f'h{a}{v}'))*c
    sw=.7/2.54*1.0;sa=IN
    # inches from GFS: mm*.7 cm /2.54
    for f in range(57,79,3):inc[f]=np.maximum(0,g(f'g{f}p')-g(f'g{f-3}p'))*np.clip(g(f'g{f}f'),0,100)/100*.7/2.54
    for w,l,n,(a,b),gf in(('A',0,41,(18,42),None),('A',1,65,(42,48),(54,72)),('B',0,47,(24,48),None),('B',1,71,(None,None),(54,78))):
        for q in K:
            v=g(f'n{n}{q}');out[w+q][k,l]=v*IN if q[0]!='c' else v
        x=h(a,b,'w',sw) if a is not None else 0
        y=h(a,b,'a',sa) if a is not None else 0
        out[w+'om'][k,l]=x+(G_(*gf) if gf else 0);out[w+'hr'][k,l]=y+(G_(*gf) if gf else 0)
        o=OA.get(d+dt.timedelta(l+1)) if w=='A' else OB.get(d+dt.timedelta(l+2))
        if o is not None:out[w+'ob'][k,l]=o
sA=cli;sB=~cli
S={k:(v[:,:,sA] if k[0]=='A' else v[:,:,sB]) for k,v in out.items()}
np.savez_compressed('data/snow/built.npz',days=np.array([str(d) for d in D]),latA=Z['lat'][sA],lonA=Z['lon'][sA],elA=Z['elev'][sA],idA=np.array(ids)[sA],latB=Z['lat'][sB],lonB=Z['lon'][sB],elB=Z['elev'][sB],**S)
for w in'AB':
    o=S[w+'ob'];print(w,'days',len(D),'cases',np.isfinite(o).sum(),'>=1in',(o>=1).sum(),'>=3',(o>=3).sum(),'>=6',(o>=6).sum(),'missing NBM %.3f OM %.3f'%(np.isnan(S[w+'m'])[np.isfinite(o)].mean(),np.isnan(S[w+'om'])[np.isfinite(o)].mean()))
