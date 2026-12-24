import sys; sys.path.insert(0,"code"); import numpy as np; from bandfit import all_,CI
ids,R=all_(); n=len(R); g=np.concatenate([np.full(len(r),q%2) for q,r in enumerate(R)]); X=np.concatenate(R); c=lambda m:X[:,CI[m]]; base,low,b3,h3,g9=X[:,20:25].T; rel,z,cc,top,up,ice,k=map(c,("rel","z","cc","etop","up","ice","k")); print(n,"moments",len(X))
s=lambda x,a,b:np.clip((x-a)/(b-a),0,1); ccx=np.where(np.isfinite(cc),cc,.98); topx=np.where(np.isfinite(top),top,20)
H=s(rel,-1.6,-.9)*(1-s(rel,.1,.6)); C=1-s(ccx,.965,.985); T=1-s(topx,26,32); W=H*np.maximum(C,.35)*T
ex=z-low; ok=low>=10
print("excess by weight and strength"); 
for a,b in((0,.05),(.05,.35),(.35,.6),(.6,.9),(.9,1.01)):
    print("  w %.2f-%.2f"%(a,b)," ".join("%d:%+.1f(%d)"%(lo,np.median(ex[m]) if (m:=ok&(W>=a)&(W<b)&(z>=lo)&(z<lo+4)).sum()>30 else np.nan,m.sum()) for lo in range(28,56,4)))
strong=(c("top")>=45)&(g9<40); real=(c("top")>=45)&(np.minimum(b3,h3)>=45); both=np.minimum(b3,h3)>=45
def rep(nm,D):
    t=c("top")-D; print("%-28s"%nm,"too strong %5d -> %5d | cores kept %.2f%% | median excess in band %+.1f, weight 0: %+.1f"%(strong.sum(),((t>=45)&(g9<40)).sum(),100*(t[real]>=40).mean(),np.median((z-D-low)[ok&(H>.9)]),np.median((z-D-low)[ok&(W<.05)])), "| cores 45+ still 45+ %.1f%%"%(100*(t[real]>=45).mean()))
rep("now",0*W)
for A in(3,4,5,6): rep("%d dB"%A,A*W)
for a,b in((1.5,.15),(2.5,.15),(2,.2),(3,.2),(2.5,.25)): rep("%.1f+%.2f(z-30)"%(a,b),W*np.maximum(0,a+b*(z-30)))
D=W*np.maximum(0,3+.2*(z-30)); left=strong&(c("top")-D>=45); print("left:",left.sum()); m=np.concatenate([np.full(len(r),q) for q,r in enumerate(R)])
for nm,v in(("rel",rel),("cc",cc),("etop",top),("up",up),("k",k),("top",c("top")),("ice",ice),("g9",g9),("beam",c("beam"))): print("  %-5s"%nm,np.round(np.nanpercentile(v[left],[5,25,50,75,95]),2))
u,t=np.unique(m[left]*1000+c("si")[left].astype(int),return_counts=True); print("most from one radar and moment:",sorted(zip(t.tolist(),[(ids[int(q)//1000],int(q)%1000) for q in u]))[-8:])
for nm,q in(("weight under .1",W<.1),("rel under -1.6",rel<-1.6),("rel over .6",rel>.6),("top 30+",top>=30),("cc .985+",ccx>=.985),("within 20 km",k<20)): print("  ",nm,(left&q).sum())
