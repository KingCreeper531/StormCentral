"""Melting layer: what sets it apart from storm cores, and how much too strong it reads. Learning moments."""
import sys,glob,os; sys.path.insert(0,"code"); import numpy as np,noaa; from scipy import ndimage as nd; from concurrent.futures import ProcessPoolExecutor
N="si a k lat lon z top rel h beam up etop cc ccl m4 m12 ice rain big age".split(); CI={n:i for i,n in enumerate(N)}
def load(i):
    f=f"band/{i}.npz"
    if os.path.exists(f): return np.load(f)["X"]
    X=np.fromfile(f"band/{i}.f32","<f4").reshape(-1,20); b,h=(noaa.read(f"raw/{i}/{k}.gz") for k in("base","hsr")); j=np.clip(np.rint((54.995-X[:,3])*100).astype(int),0,3499); k=np.clip(np.rint((X[:,4]+129.995)*100).astype(int),0,6999); F=lambda g,r:nd.maximum_filter(g,(2*r+1,2*int(r*1.25)+1))[j,k]; g=np.maximum(b,h)
    Y=np.c_[X,b[j,k],h[j,k],F(b,3),F(h,3),F(g,9)]; np.savez_compressed(f,X=Y.astype(np.float32)); return Y
def all_(): 
    ids=[i for i in open("data/L.ids").read().split() if os.path.exists(f"band/{i}.f32") and os.path.getsize(f"band/{i}.f32")]
    with ProcessPoolExecutor(3) as ex: R=list(ex.map(load,ids))
    return ids,[np.asarray(r) for r in R]
if __name__=="__main__":
    ids,R=all_(); X=np.concatenate(R); mo=np.concatenate([np.full(len(r),int(i[2:4])) for i,r in zip(ids,R)]); c=lambda n:X[:,CI[n]]; base,low,b3,h3,g9=X[:,20:25].T; print(len(ids),"moments",len(X),"cells")
    strong=(c("top")>=45)&(g9<40); real=(c("top")>=45)&(np.minimum(b3,h3)>=45); inb=(c("rel")>-1.2)&(c("rel")<.2)
    for nm,w in(("too strong",strong),("real core",real),("real core at the same height",real&inb),("too strong in the band",strong&inb)):
        print(nm,w.sum()); [print("   %-6s"%n,np.round(np.nanpercentile(c(n)[w],[5,25,50,75,95]),2)) for n in("z","rel","k","up","etop","cc","ccl","ice","rain","big","m12")] if w.sum() else None
    print("excess over NOAA's lowest beam (which it corrects), by height; stratiform = next beam at least 8 dB weaker"); st=(c("z")-c("up")>=8); ok=(low>=15)
    for lo in np.arange(-2.5,1.5,.25):
        w=ok&(c("rel")>=lo)&(c("rel")<lo+.25); f=lambda q:"%6d %+5.1f"%(q.sum(),np.median((c("z")-low)[q])) if q.sum()>50 else "      -     -"
        print("%+5.2f all %s | next beam 8 dB weaker %s | not %s | cc under .97 %s | cc over .98 %s"%(lo,f(w),f(w&st),f(w&~st),f(w&(c("cc")<.97)),f(w&(c("cc")>=.98))))
