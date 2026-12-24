import json,numpy as np,datetime as dt
src=open("eye_sum.py").read().split("for s in D[\"maps\"][P]:")[0]; exec(src)
P="MergedBaseReflectivityQC_00.50"; Hs="SeamlessHSR_00.00"; F={p:[(f,m) for f,m,k in D["files"][p]] for p in(P,Hs)}
def iv(L):    # L: (beam time or nan, there from)
    L=np.array(sorted(L,key=lambda x:x[1])); i=np.searchsorted(L[:,1],T,"right")-1; return np.where(i>=0,T-L[np.clip(i,0,None),0],np.nan)
def ages(p,s,put,mar,anyone=False):
    M={x[0]:x for x in D["maps"][p].get(s,[])}; return iv([((M[f][2]+HALF) if f in M and (anyone or M[f][4]>=mar) else np.nan,put(f,m)) for f,m in F[p]])
for mar,anyone in((.003,False),(.01,False),(0,True)):
    o={k:[] for k in("ours store","noaa store","hsr store","ours ready","noaa ready")}; S=[]
    for s in D["maps"][P]:
        if s[1:] not in ours: continue
        a=ages(P,s,lambda f,m:m,mar,anyone)
        if np.isfinite(a).mean()<.5: continue
        S.append(s); o["noaa store"].append(a); o["noaa ready"].append(ages(P,s,lambda f,m:pic.get(f,m+14),mar,anyone)); o["hsr store"].append(ages(Hs,s,lambda f,m:m,mar,anyone)); o["ours store"].append(newest([(t+HALF,m) for t,m in D["scans"][s]])); o["ours ready"].append(newest([(t+HALF,m) for t,m in ours[s[1:]].items()]))
    A={k:np.array(v)/60 for k,v in o.items()}; print("margin",mar,"any" if anyone else "","| radars",len(S))
    for x,y in(("ours store","noaa store"),("ours store","hsr store"),("ours ready","noaa ready")):
        ok=np.isfinite(A[x])&np.isfinite(A[y]); d=np.where(ok,A[y]-A[x],np.nan); m=np.nanmean(d,1); m=m[np.isfinite(m)]; r=np.random.default_rng(1); q=[np.mean(r.choice(m,len(m))) for _ in range(2000)]
        print(f"  {x} {np.median(A[x][ok]):.1f}/{A[x][ok].mean():.1f} (middle/avg) | {y} {np.median(A[y][ok]):.1f}/{A[y][ok].mean():.1f} | fresher by {m.mean():.2f} ({np.percentile(q,2.5):.2f} to {np.percentile(q,97.5):.2f}); newer {100*(d[ok]>.2).mean():.0f}%, same {100*(abs(d[ok])<=.2).mean():.0f}%, older {100*(d[ok]<-.2).mean():.0f}% | known {100*ok.mean():.0f}% of the time")
