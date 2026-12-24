"""Summer with the same width for every map: rain seen at equal false echo, and every map widened alike. Learning moments only."""
import sys; sys.path.insert(0,"code"); import numpy as np,noaa; from concurrent.futures import ProcessPoolExecutor
from score import moment
def one(i):
    r=moment(i,"maps/S",["v2"]); g=noaa.lev(np.fromfile(f"maps/S/{i}.v2.grid",np.uint8).reshape(3500,7000)); b=noaa.read(f"raw/{i}/base.gz"); h=noaa.read(f"raw/{i}/hsr.gz"); s=np.where(np.isnan(g),b,g); j=np.rint((54.995-r["la"])*100).astype(int); k=np.rint((r["lo"]+129.995)*100).astype(int); V={}
    for n,a in(("ours",s),("base",b),("lowest",h)):
        for w in range(5): v=np.full(len(j),-99.); [v.__setitem__(q,a[j[q]-w:j[q]+w+1,k[q]-w:k[q]+w+1].max()) for q in range(len(j)) if 8<j[q]<3490 and 8<k[q]<6990]; V[n,w]=v
    return dict(wet=r["wet"],V=V,rk=r["rk"],inten=r["inten"])
if __name__=="__main__":
    with ProcessPoolExecutor(4) as ex: R=list(ex.map(one,open("data/S.ids").read().split()))
    W=np.vstack([np.ones(len(R)),np.random.default_rng(1).multinomial(len(R),np.ones(len(R))/len(R),1000)]); ci=lambda d:"%+.1f (%+.1f to %+.1f)"%(d[0],*np.percentile(d[1:],[2.5,97.5]))
    for nm,m in(("everywhere",lambda r:r["rk"]>=0),("within 50 km",lambda r:r["rk"]<50),("50 km and more",lambda r:r["rk"]>=50)):
        wn=np.array([(r["wet"]&m(r)).sum() for r in R],float); C=np.arange(0,70,.5)
        def cur(n):
            a=np.array([[(r["V"][n][r["wet"]&m(r)]>=c).sum() for c in C] for r in R],float); f=np.array([[(r["V"][n][~r["wet"]&m(r)]>=c).mean() for c in C] for r in R]); N=(W@wn)[:,None]; return 100*(W@a)/N,100*(W@(f*wn[:,None]))/N
        K={n:cur(n) for n in R[0]["V"]}; print(nm)
        for cut in(5,15):
            c=int(cut*2)
            for x in("base","lowest"):
                q=np.minimum(K["ours",0][1][:,c],K[x,0][1][:,c]); at=lambda n:np.array([np.interp(q[z],K[n][1][z,::-1],K[n][0][z,::-1]) for z in range(len(q))]); print("  %2d dBZ, ours minus %s: seen at equal false echo %s"%(cut,x,ci(at(("ours",0))-at((x,0)))))
            s=lambda n:(K[n][0][:,c]+100-K[n][1][:,c])/2
            for w in range(5): print("  %2d dBZ, all widened by %d km: ours %.1f base %.1f lowest %.1f | ours-base %s | ours-lowest %s"%(cut,w,s(("ours",w))[0],s(("base",w))[0],s(("lowest",w))[0],ci(s(("ours",w))-s(("base",w))),ci(s(("ours",w))-s(("lowest",w)))))
