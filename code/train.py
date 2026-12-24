"""python3 train.py <moments: all|A> <out model.json> [p0 with] ; storms (days) are split so no day is in both parts."""
import sys,json,os,glob,numpy as np; from sklearn.ensemble import HistGradientBoostingClassifier as HG
FC=["rainHere","rainMean","rainMost","rainShare","columnHere","columnMean","columnMost","lowHere","lowMean","lowMost"]
BASE="v m1 m4 m12 m30 f5_4 f5_12 f5_30 f15_12 f15_30 km bio12 clu12 ice12 rain12 big12 cc4 cch4 ccl4 topx4 topx12 topm12 vUp m1Up m4Up e4Up f5_4Up f5_12Up bio4Up clu4Up ice4Up rain4Up big4Up seen seen1 beam above cut often oftenMean strong usual oftenAbove".split()
def ids(part):
    F=json.load(open("data/train.json"))["frames"]; F=[f for f in F if os.path.exists(f"pts/{f['id']}.f32") and os.path.exists(f"pts/{f['id']}.npz")]
    return [f["id"] for i,f in enumerate(F) if part=="all" or (part=="A")==(i%3!=2)]
def load(I):
    X=[];Y=[];W=[];G=[];T=[]
    for n,i in enumerate(I):
        d=json.load(open(f"pts/{i}.json")); m=np.fromfile(f"pts/{i}.f32","<f4").reshape(-1,d["W"]); z=np.load(f"pts/{i}.npz"); C=BASE+FC+["raw","radar"]
        x=np.stack([m[:,d["names"].index(c)] if c in d["names"] else np.full(len(m),np.nan,np.float32) for c in C],1); ok=np.isfinite(x[:,-1])&((z["kind"]<2)|z["dry"]); y=z["wet"]; k=z["kind"]; w=np.zeros(len(y)); a=max(40,(y&ok&(k==0)).sum())
        w[(k==0)&y]=1
        for q,sh in((0,1.),(1,.3),(2,.3)): m2=(k==q)&~y&ok; w[m2]=a*sh/max(1,m2.sum())
        X.append(x[ok]);Y.append(y[ok]);W.append(w[ok]);G.append(np.full(ok.sum(),n));T.append(k[ok])
    return np.concatenate(X),np.concatenate(Y),np.concatenate(W),np.concatenate(G),np.concatenate(T)
def drop(X,rng):
    """now and then a file is missing: the trees have to know that"""
    X=X.copy(); n=len(X)
    for pre,p in((("vUp","m1Up","m4Up","e4Up","f5_4Up","f5_12Up"),.05),(("bio4Up","clu4Up","ice4Up","rain4Up","big4Up"),.05),(("cc4","cch4","ccl4"),.05),(("topx4","topx12","topm12"),.05),(("bio12","clu12","ice12","rain12","big12"),.03)):
        m=rng.random(n)<p
        for c in pre: X[m,BASE.index(c)]=np.nan
    return X
def fit(X,Y,W,cols,seed=0):
    r=np.random.default_rng(3); q=Y|(r.random(len(Y))<.5); return HG(max_iter=100,learning_rate=.1,max_leaf_nodes=15,min_samples_leaf=40,l2_regularization=5.,random_state=seed,early_stopping=False).fit(drop(X,r)[q][:,cols],Y[q],sample_weight=W[q]*np.where(Y[q],1,2))
def flat(g,names):
    F=dict(features=names,base=float(np.ravel(g._baseline_prediction)[0]),roots=[],f=[],t=[],l=[],r=[],m=[])
    for it in g._predictors:
        z=it[0].nodes; o=len(F["f"]); F["roots"].append(o)
        for q in z: leaf=bool(q["is_leaf"]); F["f"].append(-1 if leaf else int(q["feature_idx"])); F["t"].append(round(float(q["value"] if leaf else q["num_threshold"]),5)); F["l"].append(0 if leaf else o+int(q["left"])); F["r"].append(0 if leaf else o+int(q["right"])); F["m"].append(int(q["missing_go_to_left"]))
    return F
def lift(P,X,T,p0,cap=10):
    km=X[:,BASE.index("km")]; raw=X[:,-2]; near=(km>20)&(km<90)&(T==0)&(P>=p0); a=np.sort(raw[near&(raw>=5)]); b=np.sort(P[near]); g=np.linspace(0,1,2001); return [round(float(v),1) for v in np.clip(np.interp(np.interp(g,b,np.linspace(0,1,len(b))),np.linspace(0,1,len(a)),a),5,cap)]
if __name__=="__main__":
    I=ids(sys.argv[1]); X,Y,W,G,T=load(I); print(len(I),"moments",len(Y),"rows, wet",Y.sum(),"farm rows",(T==2).sum(),flush=True); M={}
    for nm,cols in(("withForecast",list(range(len(BASE)+len(FC)))),("without",list(range(len(BASE))))):
        P=np.zeros(len(Y)); f=np.array([hash(i[:6])%5 for i in I])[G]
        f=(np.array([int(i[:6]) for i in I])%5)[G]
        for k in range(5): P[f==k]=fit(X[f!=k],Y[f!=k],W[f!=k],cols).predict_proba(X[f==k][:,cols])[:,1]
        np.save(f"data/P_{nm}_{sys.argv[1]}.npy",P); p=np.clip(P,1e-4,1-1e-4); print(nm,"logloss %.4f"%(-(W*np.where(Y,np.log(p),np.log(1-p))).sum()/W.sum()))
        # limits: chosen for the trees with the forecast; the others get the ones that let the same share of dry stations through
        sd=(T==0)&~Y&(X[:,BASE.index("seen1")]>-9.99); wd=W[sd]/W[(T==0)&~Y].sum(); LIM=[float(v) for v in sys.argv[3].split(",")]
        if nm=="withForecast": SH=[(wd*(P[sd]>=c)).sum() for c in LIM]; C=LIM
        else: o=np.argsort(-P[sd]); cs=np.cumsum(wd[o]); C=[round(float(P[sd][o][min(len(o)-1,np.searchsorted(cs,h))]),4) for h in SH]
        p0=C[0]; print("  limits",C)
        F=flat(fit(X,Y,W,cols),(BASE+FC)[:len(cols)]); F["from"],F["weak"],F["weakNearRain"]=C; F["lift"]=lift(P,X,T,p0); M[nm]=F
    json.dump(M,open(sys.argv[2],"w"),separators=(",",":")); print(os.path.getsize(sys.argv[2])/1e3,"kB")
