"""How big the hail was: one factor for each map, fitted on the practice cases, checked on the exam cases."""
import sys; sys.path.insert(0,"."); from size import *
N=["noaa","fill1"]; _,D,G=data("practice",N); _,X,Y=data("exam",N); g=np.concatenate(G); y=np.concatenate(Y); F=np.linspace(.3,1.3,101); print("practice",len(g),"exam",len(y),"reports; exam: always saying",round(np.median(g)),"mm is off by",np.abs(y-np.median(g)).mean().round(1))
for n in N:
    p=np.concatenate(D[n]); x=np.concatenate(X[n]); e=[np.abs(f*p-g).mean() for f in F]; f=F[int(np.argmin(e))]; print(n,"best factor",f.round(2),"practice error",min(e).round(1),"mm | exam as shown",np.abs(x-y).mean().round(1),"with the factor",np.abs(f*x-y).mean().round(1),"| exam says 2 inch and more:",[(int((x*k>=50).sum()),int(((x*k>=50)&(y>=44)).sum())) for k in (1,f)],"of",int((y>=50).sum()))
print("reports by size",np.histogram(y,[0,24,31,44,50,200])[0])
