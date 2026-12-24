"""Two questions about the learned cleaner, on the 51 tuning moments (points saved by the reach job), always on storms the model hasn't seen:
1. Did it learn the stations by heart? Train without the test storm AND without the test stations.
2. How much of the win is our radar work? Give NOAA's own two maps the same trick: the same kind of trees and the same short forecast, none of our scans."""
import pickle,sys,time,numpy as np; from sklearn.ensemble import HistGradientBoostingClassifier as HG
D=pickle.load(open("../../reach/data/B.pkl","rb")); M,cols,y,fi,st,case,w=[D[k] for k in("M","cols","y","fi","st","case","w")]; ix={c:i for i,c in enumerate(cols)}; t0=time.time()
la=np.concatenate(D["la"]); lo=np.concatenate(D["lo"]); N={k:np.concatenate([np.asarray(n[k],float) for n in D["noaa"]]) for k in D["noaa"][0]}; print(M.shape,"points; NOAA columns",list(N),flush=True)
import json; F=json.load(open("../../reach/data/F_ours.json")); ours=F["features"]; rain=[c for c in ours if c[:2]=="h_"]; print(len(ours),"inputs, forecast:",rain)
u=list(dict.fromkeys(case)); z=sorted(u,key=lambda c:-(y&(case==c)).sum()); t=[0]*5; f={}
for c in z: k=int(np.argmin(t)); f[c]=k; t[k]+=(y&(case==c)).sum()+100
fold=np.vectorize(f.get)(case); r=np.random.default_rng(3); q=y|(r.random(len(y))<np.where(st,.35,.175))
key=np.round(la*1000).astype(int)*1000003+np.round(lo*1000).astype(int); uk,inv=np.unique(key,return_inverse=True); half=np.random.default_rng(11).integers(0,2,len(uk))[inv]; rnd=np.random.default_rng(12).integers(0,2,len(y))
def fit(X,m): return HG(max_iter=100,learning_rate=.1,max_leaf_nodes=15,min_samples_leaf=40,l2_regularization=5.,random_state=0,early_stopping=False).fit(X[m],y[m],sample_weight=w[m])
def cv(X,mode="storm"):
    P=np.zeros(len(y))
    for c in range(5):
        te=fold==c; tr=~te&q
        if mode=="storm": P[te]=fit(X,tr).predict_proba(X[te])[:,1]
        else:
            for h in(0,1):
                g=fit(X,tr&((half!=h) if mode=="station" else (rnd!=h))); s=te&(half==h); P[s]=g.predict_proba(X[s])[:,1]
    return P
# my own scorer: wet and dry within the same moment, each moment weighted by its wet stations; draws are whole storms
S=st; mom=fi[S]; cs=case[S]; wet=y[S]; nm=fi.max()+1; wn=np.bincount(mom,wet,nm); dn=np.bincount(mom,~wet,nm); mc=np.array([cs[mom==i][0] if (mom==i).any() else "" for i in range(nm)]); U=sorted(set(cs)); rg=np.random.default_rng(1); W=np.ones((1001,nm))
for b in range(1,1001): cnt={}; [cnt.__setitem__(U[j],cnt.get(U[j],0)+1) for j in rg.integers(0,len(U),len(U))]; W[b]=[cnt.get(c,0) for c in mc]
def rates(show): a=np.bincount(mom,wet*show,nm); d=np.bincount(mom,(~wet)*show,nm); fa=d/np.maximum(dn,1); ww=W*wn; return 100*(W@a)/ww.sum(1),100*(ww@fa)/ww.sum(1)      # rain seen, false echo
def at_false(P,target):                      # cut the map (any score) so that its false echo is the target, on everything at once
    lo_,hi=0.,1.
    for _ in range(30):
        m=(lo_+hi)/2; fa=rates(P[S]>=m)[1][0]; lo_,hi=(m,hi) if fa>target else (lo_,m)
    return hi
hs=np.nan_to_num(N["hsr"],nan=-99)>=5; ba=np.nan_to_num(N["base"],nan=-99)>=5; H=rates(hs[S]); B=rates(ba[S]); print("NOAA lowest beam: rain %.1f false %.2f | base: rain %.1f false %.2f"%(H[0][0],H[1][0],B[0][0],B[1][0]))
X={"ours (51 inputs, 3 kinds of forecast rain)":(M[:,[ix[c] for c in ours]],"storm"),"ours, half the training rows":(M[:,[ix[c] for c in ours]],"half"),"ours, half the stations, tested on the others":(M[:,[ix[c] for c in ours]],"station"),
 "ours without forecast":(M[:,[ix[c] for c in ours if c not in rain]],"storm"),"forecast alone":(M[:,[ix[c] for c in rain]],"storm")}
no=np.stack([N[k] for k in("hsr","base")]+[N[k+"max4"] for k in("hsr","base")],1); X["NOAA's two maps, same trees, no forecast"]=(no,"storm"); X["NOAA's two maps, same trees, same forecast"]=(np.c_[no,M[:,[ix[c] for c in rain]]],"storm"); X["all: ours and NOAA's maps and forecast"]=(np.c_[M[:,[ix[c] for c in ours]],no],"storm")
R={}
for n,(x,mode) in X.items():
    P=cv(x,mode); R[n]=P; c=at_false(P,H[1][0]); a=rates(P[S]>=c); d=a[0]-H[0]; print("%-48s at the lowest beam's false echo: rain seen %.1f, against it %+.1f (%+.1f to %+.1f) | %.0f s"%(n,a[0][0],d[0],*np.percentile(d[1:],[2.5,97.5]),time.time()-t0),flush=True)
k="ours (51 inputs, 3 kinds of forecast rain)"
for n in R:
    if n==k: continue
    a=rates(R[k][S]>=at_false(R[k],H[1][0]))[0]-rates(R[n][S]>=at_false(R[n],H[1][0]))[0]; print("ours minus %-46s %+.1f (%+.1f to %+.1f)"%(n,a[0],*np.percentile(a[1:],[2.5,97.5])))
