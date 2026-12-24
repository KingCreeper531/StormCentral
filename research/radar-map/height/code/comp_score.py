"""Strongest echo against the airport radars' own (1 km squares, steps of 5 dBZ), 15 to 75 km from them. python3 comp_score.py practice [our names]"""
import sys,json,os,gzip,numpy as np
from scipy.ndimage import maximum_filter
Z=dict(np.load("../data/comp_noaa.npz")); T=json.load(open("../data/topcases.json")); BX=json.load(open("../data/tops_box.json")); AT={k.split("|")[0]:v for k,v in np.load("../data/tops_noaa.npz").items() if k.endswith("|at")}
k=np.arange(464); Y=231.5-k; X=k-231.5; D=np.hypot(Y[:,None],X[None,:]); RING=(D>=15)&(D<=75); CUT=slice(150,314)
def grid(i): la=AT[i][0]+Y/111.2; LA=np.repeat(la[:,None],464,1); return LA,AT[i][1]+X[None,:]/(111.2*np.cos(np.radians(LA)))
def get(i,n):
    b=BX[i]
    if n.startswith("noaa"):
        if f"{i}|{n}" not in Z: return None
        f=np.maximum(Z[f"{i}|{n}"],-33)
    else:
        p=f"../data/topsw/{i}.{n}.comp.gz"
        if not os.path.exists(p): return None
        f=np.frombuffer(gzip.open(p).read(),np.uint8).astype(np.float32); f=np.where(f>0,f/2-33,-33); r=int(round((f.size*b[2]/b[3])**.5)); f=f.reshape(r,-1)
        if b[2]/r<.0075: f=f.reshape(r//2,2,-1,2).max((1,3)) if "max" in n else 10*np.log10((10**(f/10)).reshape(r//2,2,-1,2).mean((1,3)))
    st=b[2]/f.shape[0]; LA,LO=grid(i); y=((b[0]-LA)/st).astype(int); x=((LO-b[1])/st).astype(int); ok=(y>=0)&(y<f.shape[0])&(x>=0)&(x<f.shape[1]); return np.where(ok,f[np.clip(y,0,f.shape[0]-1),np.clip(x,0,f.shape[1]-1)],-33)
def table(which,names):
    I=[t["s"]+t["h"] for t in T if t["set"]==which and t["s"]+t["h"]+"|ncr" in Z]; I=[i for i in I if all(get(i,n) is not None for n in names)]; tr={i:Z[i+"|ncr"][:464,:464].astype(int)*5 for i in I}; M={(i,n):get(i,n) for i in I for n in names}; rng=np.random.default_rng(5); dr=[np.arange(len(I))]+[rng.integers(0,len(I),len(I)) for _ in range(400)]; keep={}
    K={i:RING&(tr[i]>=15)&np.all([M[i,n]>=5 for n in names],0) for i in I}; print(len(I),"moments,",sum(int(x.sum()) for x in K.values()),"squares of 15 dBZ and more")
    for n in names:
        S=[]
        for i in I: e=(M[i,n]-tr[i]-2.5)[K[i]]; t=tr[i][K[i]]; m=M[i,n][K[i]]; q=RING&(tr[i]>=20); S.append([K[i].sum(),e.sum(),(e**2).sum(),m.sum(),(m**2).sum(),t.sum(),(t**2).sum(),(m*t).sum(),q.sum(),(q&(M[i,n]<5)).sum()])
        q=np.array([np.array(S,float)[d].sum(0) for d in dr]); N=q[:,0]; b=q[:,1]/N; sd=np.sqrt(q[:,2]/N-b**2); co=(q[:,7]/N-q[:,3]*q[:,5]/N**2)/np.sqrt((q[:,4]/N-(q[:,3]/N)**2)*(q[:,6]/N-(q[:,5]/N)**2)); mi=100*q[:,9]/q[:,8]
        # storm cores: the same number of squares flagged as the airport radar has at 45 dBZ and more, how many agree
        hit=[]; P=[]
        for i in I: r=RING; c=tr[i][r]>=45; m=M[i,n][r]; j=np.argsort(-m,kind="stable")[:int(c.sum())]; hit.append(c[j].sum()); P.append(c.sum())
        hit=np.array(hit,float); P=np.array(P,float); h=np.array([hit[d].sum()/max(P[d].sum(),1) for d in dr])*100; keep[n]=(sd,co,mi,h); r0=keep[names[0]]; f=lambda a,j,p=2:f"{(a-r0[j])[0]:+.{p}f} ({np.percentile((a-r0[j])[1:],2.5):+.{p}f} to {np.percentile((a-r0[j])[1:],97.5):+.{p}f})"
        print(f"{n:9s} shows {b[0]:+.1f} dB, scatter {sd[0]:.2f}, corr {co[0]:.3f}, missed {mi[0]:.1f}%, cores right {h[0]:.1f}% | against {names[0]}: scatter {f(sd,0)}, corr {f(co,1,3)}, cores {f(h,3,1)}")
if __name__=="__main__": table(sys.argv[1],["noaa2","noaa6"]+sys.argv[2:])
