"""Table of all points + models, tested on storms they never saw (one storm left out at a time)."""
from feat import *; import time; from sklearn.ensemble import HistGradientBoostingClassifier as HG
class Lab:
    def __init__(s,sets=("practice","reach"),only=None):
        s.FR=load(sets,only)
        hb=np.load(H+"/../data/habit.npz") if os.path.exists(H+"/../data/habit.npz") else None
        for x in s.FR:
            x.X=points(x); x.A=None; q=H+f"/../data/hrrr/{x.id}.npz"
            if os.path.exists(q):
                for k,v in np.load(q).items(): x.X["h_"+k]=v
            k=x.tc("km"); ok=np.isfinite(x.tc("vTZ0"))&(k<=90); o=np.lexsort((np.where(ok,k,1e9),x.tpt)); p=x.tpt[o]; t=np.full(x.n,-1); q=o[np.r_[True,p[1:]!=p[:-1]]] if len(p) else o; q=q[ok[q]]; t[x.tpt[q]]=q
            for n in("vTZ0","m1TZ0","m4TZ0","m12TZ0","m30TZ0","f5_1TZ0","f5_4TZ0","f5_12TZ0","f15_4TZ0","e1TZ0","e4TZ0","hTZ0","km"): x.X["t_"+n.replace("TZ0","")]=np.where(t>=0,x.tc(n)[np.maximum(t,0)] if len(p) else np.nan,np.nan).astype(np.float32)
            x.X["t_lower"]=x.X["agl"]-x.X["t_h"]
            if hb is not None:
                r=x.X["row"]; ok=r>=0; i=x.ra[np.maximum(r,0)]; a=np.nan_to_num(x.X["az"]); k=np.nan_to_num(x.X["km"]); d=[]
                sh=hb["share"]; us=hb["usual"]
                for da in(-1,0,1):
                    for dk in(-1,0,1): d.append(sh[i,(((a*2).astype(int)+da)%720),np.clip(k.astype(int)+dk,0,459)])
                d=np.array(d,np.float32); x.X["habit"]=np.where(ok,d.max(0),np.nan); x.X["habitm"]=np.where(ok,d.mean(0),np.nan); x.X["usual"]=np.where(ok,us[i,(a*2).astype(int)%720,np.clip(k.astype(int),0,459)]/2.-33,np.nan)
        s.S=Score(s.FR); S=s.S; s.cols=sorted({k for x in s.FR for k in x.X if k[:3]!="row"}); s.M=table(s.FR,s.cols); s.y=np.concatenate([x.wet for x in s.FR]); s.fi=np.repeat(np.arange(len(s.FR)),[x.n for x in s.FR]); s.st=np.concatenate([np.arange(x.n)<x.ns for x in s.FR]); s.case=np.array([x.f["case"] for x in s.FR])[s.fi]; s.cut=np.cumsum([x.n for x in s.FR])[:-1]
        s.w=np.zeros(len(s.y))
        for i in range(len(s.FR)):
            m=s.fi==i; a=(m&s.y).sum(); d=m&s.st&~s.y; c=m&~s.st; s.w[m&s.y]=1; s.w[d]=max(a,40)/max(1,d.sum()); s.w[c]=max(a,40)*.3/max(1,c.sum())
        v1=[]
        for x in s.FR:
            p=ROOT+f"/maps/v1/{x.id}.npz"; g=K.load("v1",x.f) if os.path.exists(p) else None; v1.append(K.dbz(g.at(x.la,x.lo)).astype(np.float32) if g else None)
        s.v1=v1
    def sp(s,P): return np.split(P,s.cut)
    def g(s,k): return s.M[:,s.cols.index(k)]
    def folds(s,n=5):
        """storms in n groups of about the same number of wet reports; a storm is never split"""
        u=list(dict.fromkeys(s.case)); z=sorted(u,key=lambda c:-(s.y&(s.case==c)).sum()); t=[0]*n; f={}
        for c in z: k=int(np.argmin(t)); f[c]=k; t[k]+=(s.y&(s.case==c)).sum()+100
        return np.array([f[c] for c in u])[np.searchsorted(np.sort(u),s.case)] if False else np.vectorize(f.get)(s.case)
    def sub(s,share=.35):
        """for training: every wet report, a share of the dry ones (they are many and alike)"""
        r=np.random.default_rng(3); return s.y|(r.random(len(s.y))<np.where(s.st,share,share*.5))
    def cv(s,cols,mask=None,make=None,est=100,leaves=15,lr=.1,**k):
        ix=[s.cols.index(c) for c in cols]; P=np.zeros(len(s.y),np.float32); m=np.ones(len(s.y),bool) if mask is None else mask; X=s.M[:,ix]; F=s.folds(); q_=s.sub(); s.models=[]
        for c in range(F.max()+1):
            te=F==c; tr=~te&m&q_; q=te&m
            if make: g=make(); g.fit(X[tr],s.y[tr],s.w[tr])
            else: g=HG(max_iter=est,learning_rate=lr,max_leaf_nodes=leaves,min_samples_leaf=40,l2_regularization=5.,random_state=0,early_stopping=False,**k).fit(X[tr],s.y[tr],sample_weight=s.w[tr])
            P[q]=g.predict_proba(X[q])[:,1]; s.models.append(g)
        return P
    # ---- from "how likely is rain at the ground" to a map in dBZ
    def ll(s,P,m=None): p=np.clip(P,1e-4,1-1e-4); w=s.w if m is None else s.w*m; return float(-(w*np.where(s.y,np.log(p),np.log(1-p))).sum()/w.sum())
def perm(L,cols,P,groups):
    """how much worse the model gets when a group of columns is shuffled within each moment (storms it never saw)"""
    r=np.random.default_rng(0); ix=[L.cols.index(c) for c in cols]; F=L.folds(); X=L.M[:,ix].copy(); b=L.ll(P); o=[]
    pick=r.random(len(L.y))<np.where(L.y,1,np.where(L.st,.4,.2)); idx=np.flatnonzero(pick); w=L.w*np.where(L.y,1,np.where(L.st,2.5,5)); fi=L.fi[idx]
    def ev(Z):
        p=np.zeros(len(idx)); 
        for c,g in enumerate(L.models): q=F[idx]==c; p[q]=g.predict_proba(Z[q])[:,1]
        p=np.clip(p,1e-4,1-1e-4); return -(w[idx]*np.where(L.y[idx],np.log(p),np.log(1-p))).sum()/w[idx].sum()
    X=X[idx]; b=ev(X); sh=np.concatenate([(lambda q:q[r.permutation(len(q))])(np.flatnonzero(fi==i)) for i in range(fi.max()+1) if (fi==i).any()]); base=np.concatenate([np.flatnonzero(fi==i) for i in range(fi.max()+1) if (fi==i).any()]); pm=np.zeros(len(idx),int); pm[base]=sh
    for n,g in groups.items():
        j=[cols.index(c) for c in g if c in cols]
        if not j: continue
        Z=X.copy(); Z[:,j]=X[pm][:,j]; o.append((ev(Z)-b,n))
    return b,sorted(o,reverse=True)
