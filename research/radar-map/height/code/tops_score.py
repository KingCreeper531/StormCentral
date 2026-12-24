"""Storm tops against the airport radars' own (thousands of feet in steps of 5), 15 to 75 km from them. python3 tops_score.py practice [our name ...]"""
import sys,json,os,gzip,numpy as np; sys.path.insert(0,"."); from eettops import cells,polar,block
Z=dict(np.load("../data/tops_noaa.npz")); E=dict(np.load("../data/tops_eet.npz")) if os.path.exists("../data/tops_eet.npz") else {}; T=json.load(open("../data/topcases.json")); FT=.3048
def ids(which): return [t["s"]+t["h"] for t in T if t["set"]==which and t["s"]+t["h"]+"|net" in Z]
def ring(): k=np.arange(116); d=np.hypot((k[:,None]-57.5)*4,(k[None,:]-57.5)*4); return (d>=15)&(d<=75)
def sample(f,box,LA,LO): st=box[2]/f.shape[0]; y=((box[0]-LA)/st).astype(int); x=((LO-box[1])/st).astype(int); ok=(y>=0)&(y<f.shape[0])&(x>=0)&(x<f.shape[1]); return block(np.where(ok,f[np.clip(y,0,f.shape[0]-1),np.clip(x,0,f.shape[1]-1)],0))
def get(i,n):
    LA,LO=cells(Z[i+"|at"]); 
    if n.startswith("noaa"): return sample(np.maximum(Z[i+"|"+n],0)*(.3048 if "L3" in n else 1),Z[i+"|box"],LA,LO) if i+"|"+n in Z else None
    if n.startswith("eet"):
        if i+"|v" not in E: return None
        v,d=E[i+"|v"],E[i+"|d"]
        if n=="eetmax": return v.max(0)
        q=np.argsort(np.where(d<30,400+d,d),0)[0]; return np.take_along_axis(v,q[None],0)[0]            # nearest one that isn't straight below its own blind cone
    p=f"../data/topsw/{i}.{n}.gz"
    if not os.path.exists(p): return None
    f=np.frombuffer(gzip.open(p).read(),np.uint8).astype(np.float32)/10; b=Z[i+"|box"]; r=int(round((f.size*b[2]/b[3])**.5)); return sample(f.reshape(r,-1),b,LA,LO)
def table(which,names):
    """scatter: spread of (map - airport radar) once each map's own steady difference is taken off, on squares where every map shows a top; missed: airport radar has 15,000 ft and more, map has nothing"""
    R=ring(); I=[i for i in ids(which) if all(get(i,n) is not None for n in names)]; tr={i:Z[i+"|net"][:116,:116].astype(float) for i in I}; M={(i,n):get(i,n)/FT for i in I for n in names}; rng=np.random.default_rng(5); dr=[np.arange(len(I))]+[rng.integers(0,len(I),len(I)) for _ in range(400)]; keep={}
    allk={i:R&(tr[i]>=3)&(tr[i]<15)&np.all([M[i,n]>=5 for n in names],0) for i in I}; print(len(I),"moments,",sum(int(k.sum()) for k in allk.values()),"squares")
    for n in names:
        S=[]
        for i in I:
            t=tr[i]; m=M[i,n]; k=allk[i]; e=(m-(t-1)*5-2.5)[k]; q=R&(t>=4)&(t<15); S.append([k.sum(),e.sum(),(e**2).sum(),q.sum(),(q&(m<5)).sum(),m[k].sum(),(m[k]**2).sum(),t[k].sum(),(t[k]**2).sum(),(m[k]*t[k]).sum()])
        q=np.array([np.array(S,float)[d].sum(0) for d in dr]); N=q[:,0]; b=q[:,1]/N; sd=np.sqrt(q[:,2]/N-b**2); mi=q[:,4]/q[:,3]; co=(q[:,9]/N-q[:,5]*q[:,7]/N**2)/np.sqrt((q[:,6]/N-(q[:,5]/N)**2)*(q[:,8]/N-(q[:,7]/N)**2)); keep[n]=(sd,co,mi); ref=keep[names[0]]; f=lambda a,j,p=2:f"{(a-ref[j])[0]:+.{p}f} ({np.percentile((a-ref[j])[1:],2.5):+.{p}f} to {np.percentile((a-ref[j])[1:],97.5):+.{p}f})"
        print(f"{n:10s} steady difference {b[0]:+5.1f} kft, scatter {sd[0]:.2f}, corr {co[0]:.3f}, missed {100*mi[0]:4.1f}% | against {names[0]}: scatter {f(sd,0)}, corr {f(co,1,3)}, missed {f(100*mi,2,1) if 0 else ''}")
if __name__=="__main__": table(sys.argv[1],sys.argv[2:] or ["noaa8","noaa4","noaaL32","noaaL36","noaaL310","eet","eetmax"])
