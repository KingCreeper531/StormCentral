import sys; sys.path.insert(0,sys.argv[1]); sys.path.insert(0,sys.argv[2]); import numpy as np,pandas as pd,clogit as C
from null import world,L
from multiprocessing import Pool
def one(a):
    lm,s,w,by,seed=a; r=np.random.default_rng(seed); ls,lp=lm*.718/1.075,lm*.879/1.075
    d,h,e=world(r,200,87,3,s,lm,ls,lp); g=s*h+r.gumbel(size=len(h)); d["tor"]=g==pd.Series(g).groupby(d.set).transform("max").to_numpy()
    f,h2,_=world(r,610,260,2,s,lm,ls,lp)
    t={"mesh":w*f.mesh+(1-w)*L(lm,h2,r)+.5*r.normal(size=len(f)),"size":s*h2+r.gumbel(size=len(h2))}[by]
    t=pd.Series(np.asarray(t)); f["tor"]=(t==t.groupby(f.set).transform("max")).to_numpy()
    u=[C.odds(d,x)["odds"] for x in("mesh","std","pair")]; R=C.odds(d,"pair",["std"],["mesh"]); F=C.odds(f,"pair",["std"],["mesh"])
    c=R["p"]<.05 and R["odds"]>=1.25; b=R["b"]-F["b"]-1.96*np.hypot(R["se"],F["se"])>0
    return (*u,R["odds"],F["odds"],c,c and b)
if __name__=="__main__":
    with Pool(4) as p:
        for by,w in (("mesh",.8),("mesh",1.),("size",0)):
            for lm in (.9,.8,.7,.6):
                s=(1.45 if lm>=.8 else 1.9 if lm>.65 else 2.4)
                x=np.array(p.map(one,[(lm,s,w,by,i) for i in range(300)],chunksize=5),float); m=np.median(x,0); q=100*x.mean(0)
                print(f"fake by {by} {w} link {lm} | alone {m[0]:.2f} {m[1]:.2f} {m[2]:.2f} | beside {m[3]:.2f} | fake {m[4]:.2f} | rules 1+2 {q[5]:.0f} | 1 to 3 {q[6]:.0f}",flush=True)
