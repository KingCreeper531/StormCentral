"""Hail size: which map says best how big it was? Fitted on all practice cases but one, checked on that one. python3 size.py practice noaa l3:densitybest ... | size.py exam (uses the practice fit)"""
import sys; sys.path.insert(0,"."); from hail_score import *
def data(which,names):
    cs=[c for c in C if c["set"]==which and all(have(n,c) for n in names)]; return cs,{n:[np.array([near(field(c,n),c,x[1],x[2],5) for x in reps(c,.75)]) for c in cs] for n in names},[np.array([x[3]*25.4 for x in reps(c,.75)]) for c in cs]
def fit(X,y): A=np.c_[np.ones(len(y)),*[np.log(np.maximum(x,1e-2)) for x in X]]; w,*_=np.linalg.lstsq(np.vstack([A,1e-1*np.eye(A.shape[1])]),np.r_[np.log(y),np.zeros(A.shape[1])],rcond=None); return w
def use(w,X): return np.exp(np.c_[np.ones(len(X[0])),*[np.log(np.maximum(x,1e-2)) for x in X]]@w)
if __name__=="__main__":
    names=sys.argv[2:]; cs,D,G=data(sys.argv[1],list(dict.fromkeys(x for n in names for x in n.split("+")))); g=np.concatenate(G); print(len(cs),"cases",len(g),"reports of 0.75 inch and more, mean",g.mean().round(1),"mm; always saying the usual size:",np.abs(g-np.median(g)).mean().round(1),"mm")
    raw=np.concatenate(D["noaa"]) if "noaa" in D else None
    if raw is not None: print("noaa as shown error",np.abs(raw-g).mean().round(1),"corr",np.corrcoef(raw,g)[0,1].round(2))
    for n in names:
        P=[]
        for i in range(len(cs)):
            if sys.argv[1]=="practice": tr=[j for j in range(len(cs)) if j!=i]; w=fit([np.concatenate([D[k][j] for j in tr]) for k in n.split("+")],np.concatenate([G[j] for j in tr]))
            else:
                if i==0: _,D2,G2=data("practice",n.split("+")); w=fit([np.concatenate(D2[k]) for k in n.split("+")],np.concatenate(G2))
            P.append(use(w,[D[k][i] for k in n.split("+")]))
        p=np.concatenate(P); big=g>=50; print(f"{n:40s} error {np.abs(p-g).mean():.1f} mm, corr {np.corrcoef(p,g)[0,1]:.2f}, 2 inch and more ({big.sum()}): shows {p[big].mean():.0f} for {g[big].mean():.0f}, the rest {p[~big].mean():.0f} for {g[~big].mean():.0f} | weights {w.round(2)}")
