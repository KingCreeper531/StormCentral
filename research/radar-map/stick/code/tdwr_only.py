"""Third proof: places where the airport radar sees rain and the normal radars see nothing. Does NOAA's map show rain there? Newest scans only, airport radars 65 km and more from a normal one."""
import sys,json,numpy as np; from age import *
Q=json.load(open(R+"/radars.json")); sa=np.array([[q[2],q[3]] for q in Q]); tot={}
def smooth(v,n):   # share of the 3x3 (n=1) or bigger window with 15 dBZ and more
    a=np.pad((np.nan_to_num(v,nan=-99)>=15).astype(float),n,mode="edge"); return sum(a[i:i+v.shape[0],j:j+v.shape[1]] for i in range(2*n+1) for j in range(2*n+1))/(2*n+1)**2
for f in frames("practice"):
    M={m:load(m,f) for m in("noaa:base","noaa:hsr")}; T=when(f)
    if None in M.values(): continue
    for t in "CLT PBI CMH CVG MCI JFK IAH BWI EWR DAY MCO DFW".split():
        sc=scans(t,"TZL",T,12)[-1:]
        if not sc: continue
        d0=sc[0][1]; a,o,d=box(d0["lat"],d0["lon"],60,1); A=X.sample(d0,a,o); see=smooth(A,2)>.9
        if ((d>5)&(d<60)&see).sum()<50: continue
        n=np.argsort(km(d0["lat"],d0["lon"],sa[:,0],sa[:,1]))[:3]; top=np.full(a.shape,-99.)
        for i in n:
            for _,z in scans(Q[i][0][1:],"N0B",T,14)[-3:]: top=np.maximum(top,np.nan_to_num(X.sample(z,a,o),nan=-99.))
        big=np.pad(top,3,mode="edge"); none=np.max([big[i:i+a.shape[0],j:j+a.shape[1]] for i in range(7) for j in range(7)],axis=0)<5      # nothing within 3 km in the last scans of the three nearest
        only=(d>5)&(d<60)&see&none; both=(d>5)&(d<60)&see&(top>=15); dry=(d>5)&(d<60)&none&(np.nan_to_num(A,nan=-99)<0); r={}
        for m,g in M.items():
            v=np.nan_to_num(dbz(g.at(a,o)),nan=-99)>=5
            for k,b in(("only the airport radar sees it",only),("both see it",both),("nobody sees anything",dry)): x=tot.setdefault((m,k),[0,0]); x[0]+=int((v&b).sum()); x[1]+=int(b.sum())
            r[m]="%d of %d"%((v&only).sum(),only.sum())
        if only.sum()>20: print(f["id"],t,"km2 only the airport radar sees, shown by",r,flush=True)
for (m,k),x in tot.items(): print(m,"|",k,": shows echo on %d of %d km2 = %.1f%%"%(x[0],x[1],100*x[0]/max(1,x[1])))
