"""The present second: which map is most like the airport radar's own scan? python3 nowscore.py"""
import sys,json,os; sys.path.insert(0,"code"); import numpy as np,noaa,l3read as X
a=np.arange(-59.5,60,1.); XX,YY=np.meshgrid(a,a); R0=np.hypot(XX,YY); SUB=[(-.25,-.25),(.25,.25),(-.25,.25),(.25,-.25)]; KA=4/3*6371.
def mean(f):
    o=0;n=0
    for u,w in SUB: v=f(XX+u,YY+w); o=o+np.where(np.isnan(v),0,np.maximum(v,0)); n=n+~np.isnan(v)
    return np.where(n>=2,o/np.maximum(n,1),np.nan)
def truth(p):
    d=X.read(open(p,"rb").read()); t=np.where(d["tab"]<-90,-99,d["tab"]); t[:2]=-99
    def f(x,y):
        k=np.hypot(x,y); az=np.degrees(np.arctan2(x,y))%360; phi=k/KA; s=KA*np.sin(phi)/np.cos(np.radians(d["el"])+phi); g=np.floor(s/d["gate"]).astype(int)-d["first"]; r=d["lut"][(az*10).astype(int)%3600]; ok=(g>=0)&(g<d["D"].shape[1])&(r>=0); return np.where(ok,t[d["D"][np.where(ok,r,0),np.clip(g,0,d["D"].shape[1]-1)]],np.nan)
    return mean(f)
def matched(A,T,m,t=30.):
    k=int(((T>=t)&m).sum()); q=np.where(m,A,-1); c=np.partition(q.ravel(),-k)[-k]; B=q>=max(c,.1); Z=(T>=t)&m; return float((B&Z).sum()/(B|Z).sum())
rows=[]; G={}
for n in range(40):
    d=f"now3/{n}"
    if not os.path.exists(d+"/ours.f32"): continue
    I=json.load(open(d+"/in.json")); O=np.fromfile(d+"/ours.f32","<f4").reshape(-1,2,120,120); W=json.load(open(d+"/arrows.json"))
    for i,mo in enumerate(I["moments"]):
        if not W[i]: continue
        T=truth(d+"/"+mo["tz"]); la,lo=I["lat"],I["lon"]
        # the arrow of the radar that sees the airport lowest
        w=min(W[i],key=lambda s:s["h"]+np.hypot((la-s["lat"])*111.2,(lo-s["lon"])*88)*.0087+(np.hypot((la-s["lat"])*111.2,(lo-s["lon"])*88)**2)/17000); mv=w["motion"] or dict(east=0,north=0); V={"ours, standing still":O[i,0],"ours, moved to now":O[i,1]}
        for k,nm in(("base","NOAA base"),("hsr","NOAA lowest beam")):
            fn,age=mo["noaa"][k]; key=d+"/"+fn
            if key not in G: G.clear() if len(G)>6 else None; G[key]=(np.load(key+'.cut.npy'),np.load(key+'.cut.v.npy'))
            g=G[key]
            def f(x,y,s=0): x=x-mv["east"]*s/1000; y=y-mv["north"]*s/1000; b=la+y/111.2; jj=np.rint((54.995-b)/.01).astype(int)-g[0][0]; ii=np.rint((lo+x/111.2/np.cos(np.radians(b))+129.995)/.01).astype(int)-g[0][1]; h,w_=g[1].shape; ok=(jj>=0)&(ii>=0)&(jj<h)&(ii<w_); v=np.where(ok,g[1][np.clip(jj,0,h-1),np.clip(ii,0,w_-1)],-999); return np.where(v<-900,np.nan,v)
            V[nm]=mean(f); V[nm+", moved"]=mean(lambda x,y:f(x,y,age))
        m=(R0>8)&(R0<58)&~np.isnan(T)&~np.any([np.isnan(v) for v in V.values()],0)
        if ((T>=30)&m).sum()<60: continue
        rows.append(dict(ev=n,age=w["age"],nage=[mo["noaa"][k][1] for k in("base","hsr")],speed=float(np.hypot(mv["east"],mv["north"])),v={k:(matched(A,T,m),float(np.corrcoef(A[m],T[m])[0,1])) for k,A in V.items()}))
ev=np.array([r["ev"] for r in rows]); U=sorted(set(ev)); rng=np.random.default_rng(1); B=[np.concatenate([np.flatnonzero(ev==U[j]) for j in rng.integers(0,len(U),len(U))]) for _ in range(2000)]
print(len(rows),"moments in",len(U),"hours; our scan %.1f min old, NOAA's files say %.1f and %.1f; storms %.0f m/s (all: middle)"%(np.median([r["age"] for r in rows])/60,*(np.median([r["nage"][k] for r in rows])/60 for k in(0,1)),np.median([r["speed"] for r in rows])))
val=lambda k,i:np.array([r["v"][k][i] for r in rows]); print("%-26s same place, 30 dBZ+   likeness"%"")
for k in rows[0]["v"]: print("%-26s %6.1f%%              %.3f"%(k,100*val(k,0).mean(),val(k,1).mean()))
def diff(a,b,i,mask=None):
    x=val(a,i)-val(b,i); q=np.percentile([x[w].mean() for w in B],[2.5,97.5]); per=[x[ev==u].mean() for u in U]; s=100 if i==0 else 1; return ("%+.1f (%+.1f to %+.1f)" if i==0 else "%+.3f (%+.3f to %+.3f)")%(s*x.mean(),s*q[0],s*q[1])+(" better in %d of %d hours"%(sum(p>0 for p in per),len(U)) if i==0 else "")
for a,b in(("ours, moved to now","ours, standing still"),("ours, moved to now","NOAA base"),("ours, moved to now","NOAA lowest beam"),("ours, moved to now","NOAA base, moved"),("ours, moved to now","NOAA lowest beam, moved"),("ours, standing still","NOAA base"),("ours, standing still","NOAA lowest beam")): print("%s - %s: %s | likeness %s"%(a,b,diff(a,b,0),diff(a,b,1)))
old=np.array([r["age"] for r in rows])>=240; x=val("ours, moved to now",0)-val("ours, standing still",0); print("moving with scans over 4 min old: %+.1f (%d moments), younger: %+.1f"%(100*x[old].mean(),old.sum(),100*x[~old].mean()))
json.dump(rows,open("data/now3_rows.json","w"))
