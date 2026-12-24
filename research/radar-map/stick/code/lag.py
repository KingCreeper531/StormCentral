"""At which minute of the ground reports does a map fit best? And what does the stick notice at rain edges?"""
import sys,numpy as np; import stick as S; from stick import *
def shifted(T,F,k):   # T with the truth k minutes later (k<0: earlier)
    w=[];ok=[]
    for f in F:
        t=truth(f)
        for l in t["line"]: c=l[t["back"]+k]; w.append(c not in ".?"); ok.append(c!="?")
    return np.array(w),np.array(ok)
def edge(F,mins=15):  # rain began or ended within so many minutes of the frame's time
    e=[]
    for f in F:
        t=truth(f)
        for l in t["line"]: q=[c!="." for c in l[t["back"]-mins:t["back"]+mins+1] if c!="?"]; e.append(any(q) and not all(q))
    return np.array(e)
if __name__=="__main__":
    maps=sys.argv[1:] or ["noaa:base","noaa:hsr","v1"]; F=frames("practice"); V={m:values(m,F) for m in maps}; T=Table(F); w0=T.wet.copy(); E=edge(F); print("stations with a beginning or an end within 15 min:",int(E.sum()),"of which wet at the moment",int((E&w0).sum()))
    snow=np.isin(T.kind,["wide winter storm","mountain snow"])
    for m in maps:
        show=np.nan_to_num(T.col(V[m])[0],nan=-99.)>=5
        for n,mask in(("all",None),("near an edge",E),("near an edge, snow storms",E&snow),("near an edge, others",E&~snow)):
            r=[]
            for k in range(-30,21,5): w,ok=shifted(T,F,k); T.wet=w; r.append(sum(x[0] for x in at5(curve(T,np.where(show,30.,-99.),ok if mask is None else mask&ok),5))/2)
            print(f"{m:10s} {n:26s}"," ".join(f"{k:+d}:{x:.1f}" for k,x in zip(range(-30,21,5),r)),flush=True)
        T.wet=w0
