"""python3 outside_score.py : ours and NOAA's two maps against stations in Alaska, Hawaii, Puerto Rico and Guam"""
import json,numpy as np
O=json.load(open("../data/outside.json")); NA=["ours","NOAA base","NOAA lowest beam"]; rng=np.random.default_rng(4)
for reg in ("ALASKA","HAWAII","CARIB","GUAM","all"):
    M=[np.array([[x[1],x[3],x[4],x[5],x[6]] for x in rows],float).reshape(-1,5) for r,t,rows in O if reg in(r,"all") and rows]; M=[m[(m[:,2]>-900)&(m[:,3]>-900)] for m in M]; n=len(M); dr=[np.arange(n)]+[rng.integers(0,n,n) for _ in range(500)]
    al=np.concatenate(M); print(f"{reg}: {n} moments, {len(al)} reports, {int(al[:,0].sum())} wet")
    if al[:,0].sum()<5: continue
    def st(k,d,thr): a=np.concatenate([M[i] for i in d]); w=a[:,0]>0; v=a[:,1+k]>=thr; return 100*v[w].mean(),100*v[~w].mean()
    for k,nm in enumerate(NA): p,f=st(k,dr[0],5); print(f"   {nm:18s} rain seen {p:.1f}%, dry places empty {100-f:.1f}%, right {(p+100-f)/2:.1f}")
    for k in (1,2):
        R=[]
        for d in dr:
            a=np.concatenate([M[i] for i in d]); w=a[:,0]>0
            if w.sum()<5: continue
            f0=(a[~w,1]>=5).mean(); f1=(a[~w,1+k]>=5).mean(); f=min(f0,f1)
            def pod(c): v=np.sort(a[~w,c])[::-1]; t=max(5,v[int(f*len(v))] if f<(v>=5).mean() else 5); return (a[w,c]>t).mean() if f<(v>=5).mean() else (a[w,c]>=5).mean()
            R.append(100*(pod(1)-pod(1+k)))
        print(f"   at equal false echo, ours against {NA[k]}: {R[0]:+.1f} ({np.percentile(R[1:],2.5):+.1f} to {np.percentile(R[1:],97.5):+.1f})")
    if reg=="ALASKA":
        for lo,hi in ((0,50),(50,100),(100,230)): 
            b=al[(al[:,4]>=lo)&(al[:,4]<hi)&(al[:,0]>0)]; print(f"   {lo} to {hi} km: {len(b)} wet, seen "+", ".join(f"{nm} {100*(b[:,1+k]>=5).mean():.0f}%" for k,nm in enumerate(NA)))
