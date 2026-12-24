"""Rain gauges against ours at the same echo strength, in the melting layer (by weight) and outside it. Learning moments."""
import sys,json,gzip; sys.path.insert(0,"code"); import numpy as np; from bandfit import all_,CI; from scipy.spatial import cKDTree
ids,R=all_(); s=lambda x,a,b:np.clip((x-a)/(b-a),0,1); rows=[]
for q,(i,X) in enumerate(zip(ids,R)):
    c=lambda m:X[:,CI[m]]; rel,cc,top=c("rel"),np.where(np.isfinite(c("cc")),c("cc"),.98),np.where(np.isfinite(c("etop")),c("etop"),20); W=s(rel,-1.6,-.9)*(1-s(rel,.1,.6))*np.maximum(1-s(cc,.965,.985),.35)*(1-s(top,26,32)); xy=lambda la,lo:np.c_[np.asarray(la)*111.2,np.asarray(lo)*88]; T=cKDTree(xy(c("lat"),c("lon"))); t=json.load(gzip.open(f"truth/{i}.json.gz"))
    for a in t["stations"]:
        L=a["line"][t["back"]-5:t["back"]+15]
        if a.get("rate") is None or set(L)-{"r"}: continue
        n=T.query_ball_point(xy([a["lat"]],[a["lon"]])[0],1.8)
        if n: rows.append((q,W[n].mean(),10*np.log10((10**(c("z")[n]/10)).mean()),a["rate"],X[n,20].mean(),X[n,21].mean(),rel[n].mean()))
A=np.array(rows); print(len(ids),"moments",len(A),"gauges in steady rain under 28 dBZ and more")
for lo,hi in((28,32),(32,36),(36,40),(40,60)):
    for nm,w in(("outside",A[:,1]<.05),("partly",(A[:,1]>=.05)&(A[:,1]<.6)),("in the melting layer",A[:,1]>=.6)):
        m=w&(A[:,2]>=lo)&(A[:,2]<hi); r=A[m,3]; Z=lambda r:10*np.log10(200*max(r,.05)**1.6)
        if m.sum()<4: print(lo,hi,nm,m.sum()); continue
        rng=np.random.default_rng(1); bs=[Z(rng.choice(r,len(r)).mean()) for _ in range(500)]; print("ours %d-%d dBZ, %-21s %3d gauges | mean rain %.1f mm/h = %.1f dBZ (%.1f to %.1f) | ours %.1f base %.1f lowest %.1f"%(lo,hi,nm,m.sum(),r.mean(),Z(r.mean()),*np.percentile(bs,[2.5,97.5]),A[m,2].mean(),A[m,4].mean(),A[m,5].mean()))
