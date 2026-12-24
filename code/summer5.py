"""Does NOAA's base map read the same summer rain stronger? Learning moments only, at stations with rain."""
import sys; sys.path.insert(0,"code"); import numpy as np
from concurrent.futures import ProcessPoolExecutor
from summer4 import one
if __name__=="__main__":
    with ProcessPoolExecutor(4) as ex: R=list(ex.map(one,open("data/S.ids").read().split()))
    c=lambda f:np.concatenate([f(r) for r in R]); wet=c(lambda r:r["wet"]); rk=c(lambda r:r["rk"]); V={(n,w):c(lambda r:r["V"][n,w]) for n in("ours","base","lowest") for w in(0,2)}
    for a,b in((0,50),(50,100),(100,150),(150,400)):
        m=wet&(rk>=a)&(rk<b); o,x,h=(V[n,2][m] for n in("ours","base","lowest")); k=(o>=5)&(x>=5)&(h>=5); print("%3d-%3d km, strongest within 2 km, both there (%d): ours minus base, middle %+.1f, minus lowest %+.1f"%(a,b,k.sum(),np.median((o-x)[k]),np.median((o-h)[k])))
        w=(V["base",0][m]>=15)&(V["ours",0][m]<15); print("     base 15+ and ours under it: %d; within 2 km ours has 15+ in %d, 5 to 15 in %d, nothing in %d"%(w.sum(),(o[w]>=15).sum(),((o[w]>=5)&(o[w]<15)).sum(),(o[w]<5).sum()))
    # one shift for all of ours from 5 dBZ on
    wn=np.array([r["wet"].sum() for r in R],float)
    for d in(0,1,2,3,4,5):
        a=np.array([(r["V"]["ours",0][r["wet"]]>=15-d).sum() for r in R]); f=np.array([(r["V"]["ours",0][~r["wet"]]>=15-d).mean() for r in R]); print("ours read %d dB stronger, from 15 dBZ: seen %.1f dry shown %.2f score %.1f"%(d,100*a.sum()/wn.sum(),100*(f*wn).sum()/wn.sum(),50*a.sum()/wn.sum()+50*(1-(f*wn).sum()/wn.sum())))
