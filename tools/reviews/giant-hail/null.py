"""No sign of its own: hail, MESH, the spread and the pair all follow one hidden strength, each with its own error. How often do the final rules say yes?"""
import sys; sys.path.insert(0,sys.argv[1]); import numpy as np,pandas as pd,clogit as C
from multiprocessing import Pool
L=lambda lam,h,r:lam*h+np.sqrt(1-lam**2)*r.normal(0,1,len(h))
def world(r,sets,spells,k,s,lm,ls,lp,own=0.):
    n=sets*(k+1); st=np.repeat(np.arange(sets),k+1); sp=np.repeat(r.integers(0,spells,sets),k+1); h=r.normal(0,1,n); e=r.normal(0,1,n)
    d=pd.DataFrame(dict(set=st,spell=sp,name=np.arange(n),mesh=L(lm,h,r),std=L(ls,h,r)));  d["pair"]=lp*h+np.sqrt(1-lp**2)*e
    return d,h,e
def one(a):
    (lm,s,own,seed)=a; r=np.random.default_rng(seed); ls,lp=lm*.718/1.075,lm*.879/1.075
    d,h,e=world(r,200,87,3,s,lm,ls,lp); g=s*h+own*e+r.gumbel(size=len(h)); d["tor"]=g==pd.Series(g).groupby(d.set).transform("max").to_numpy()
    f,h2,_=world(r,610,260,2,s,lm,ls,lp); t=.8*f.mesh+.6*L(lm,h2,r); f["tor"]=t==t.groupby(f.set).transform("max")
    u=[C.odds(d,x)["odds"] for x in("mesh","std","pair")]
    R=C.odds(d,"pair",["std"],["mesh"]); F=C.odds(f,"pair",["std"],["mesh"])
    c=[R["p"]<.05 and R["b"]>0, R["odds"]>=1.25, R["b"]-F["b"]-1.96*np.hypot(R["se"],F["se"])>0]
    c.append(C.simex(d,"pair",["std"],["mesh"],dict(mesh=.22*d.mesh.std(),std=.25*d["std"].std()),copies=4)["odds"]>=1.25 if all(c) else False)
    return (*u,R["odds"],F["odds"],c[0] and c[1],all(c),R["hi"]<1.25)
if __name__=="__main__":
    print("MESH's link to strength | alone: MESH, spread, pair | pair beside tools | fake | p and 1.25 | full YES | clear no")
    with Pool(4) as p:
        for lm in (.95,.9,.8,.7,.6):
            s=1.075/lm*1.12
            x=np.array(p.map(one,[(lm,s,0.,i) for i in range(300)],chunksize=5),float); m=np.median(x,0); q=100*x.mean(0)
            print(f"{lm} | {m[0]:.2f} {m[1]:.2f} {m[2]:.2f} | {m[3]:.2f} | {m[4]:.2f} | {q[5]:.0f} | {q[6]:.0f} | {q[7]:.0f}",flush=True)
