# corrections and weights learned only from days already over when a forecast is made
import numpy as np,json,sys,warnings
from scipy.optimize import nnls
warnings.filterwarnings('ignore')
M=json.load(open('w/meta.json')); lat=np.array(M['lat']);lon=np.array(M['lon']);el=np.array(M['el']);rec=np.array(M['rec'])
def km(): 
    a=np.radians(lat);b=np.radians(lon); c=np.sin(a)[:,None]*np.sin(a)+np.cos(a)[:,None]*np.cos(a)*np.cos(b[:,None]-b); return 6371*np.arccos(np.clip(c,-1,1))
KM=km()
def near_weights(L=150.,dz=300.,self_ok=False):
    W=np.exp(-(KM/L)**2-((el[:,None]-el)/dz)**2)
    if not self_ok: np.fill_diagonal(W,0)
    return W
def bias(E,run,D,tau,c,mode,W=None):
    """E (runs,stations): forecast minus measured, NaN if missing. Only runs whose day D was over before `run`."""
    r=np.arange(E.shape[0]); ok=(r+D<=run-1); w=np.where(ok,np.exp(-(run-1-D-r)/tau),0.)[:,None]; f=np.isfinite(E)
    s=np.nansum(np.where(f,E,0)*w,0); n=(f*w).sum(0)
    if mode=='own': return s/(n+c)
    if mode=='near': return (W@s)/(W@n+c)
    return np.zeros(E.shape[1])
def fit_w(X,y):
    """weights >=0 that add up to 1 (strongly pushed), least squares"""
    q=np.isfinite(X).all(1)&np.isfinite(y); X=X[q];y=y[q]
    if len(y)<200: return np.full(X.shape[1],1/X.shape[1])
    d=X-y[:,None]; C=d.T@d/len(d); C+=np.eye(len(C))*np.trace(C)/len(C)*.05
    # min w'Cw, sum w=1, w>=0
    A=np.linalg.cholesky(C).T; B=np.vstack([A,1e3*np.ones(len(C))*np.sqrt(np.trace(C)/len(C))]); b=np.r_[np.zeros(len(C)),1e3*np.sqrt(np.trace(C)/len(C))]
    w,_=nnls(B,b,maxiter=500); return w/w.sum()
def groups(): # which local model a place has: its own short-range model
    g=np.zeros(len(rec),int); g[np.isin(rec,['nor'])]=1; g[np.isin(rec,['d2'])]=2; g[np.isin(rec,['uk2'])]=3; g[np.isin(rec,['aro'])]=4; g[np.isin(rec,['dmi','knmi','ifs'])]=5; return g
G=groups()
def run_mix(F,O,members,runs,tau=20,c=4,mode='own',W=None,wtau=30,region=True,avail=None,equal=False):
    """F (run,src,station,D), O (run,station,D) -> mix (run,station,D) for the wanted runs"""
    NR,_,NS,ND=F.shape; out=np.full((NR,NS,ND),np.nan,np.float32); Wt={}
    # corrected members, causal
    X=np.full((NR,len(members),NS,ND),np.nan,np.float32)
    for D in range(ND):
        for i,m in enumerate(members):
            E=F[:,m,:,D]-O[:,:,D]
            if np.isfinite(F[:,m,:,D]).sum()==0: continue
            for r in range(NR): X[r,i,:,D]=F[r,m,:,D]-bias(E,r,D,tau,c,mode,W)
    for r in runs:
        for D in range(ND):
            past=[p for p in range(max(0,r-wtau-D),r-D) ]   # p+D<=r-1
            for g in (np.unique(G) if region else [0]):
                S=np.where(G==g)[0] if region else np.arange(NS)
                x=X[r][:,S,D]                                  # members x stations
                pat=np.isfinite(x); 
                for key in np.unique(pat.T,axis=0):
                    if key.sum()==0: continue
                    s=S[(pat.T==key).all(1)]; k=np.where(key)[0]
                    # weights learned at all places of the group (all groups if thin)
                    Xp=X[past][:,k][:,:,S,D]; Yp=O[past][:,S,D]
                    A=np.moveaxis(Xp,1,-1).reshape(-1,len(k)); y=Yp.reshape(-1)
                    if (np.isfinite(A).all(1)&np.isfinite(y)).sum()<200:
                        Xp=X[past][:,k][:,:,:,D]; A=np.moveaxis(Xp,1,-1).reshape(-1,len(k)); y=O[past][:,:,D].reshape(-1)
                    w=np.full(len(k),1/len(k)) if equal else fit_w(A,y)
                    out[r,s,D]=(X[r][k][:,s,D]*w[:,None]).sum(0); Wt[(r,D,g)]=dict(zip([int(members[i]) for i in k],np.round(w,2)))
    return out,Wt
def score(A,B,O,q,nb=2000,block=3,seed=0,kind='mae'):
    """A, B, O (run,station) masks q; daily mean errors and a range by blocks of days for A against B"""
    f=np.isfinite(A)&np.isfinite(B)&np.isfinite(O)&q
    e=(lambda x:np.abs(x-O)) if kind=='mae' else (lambda x:(x-O)**2)
    n=f.sum(1); d=np.where(n>0)[0]
    if not len(d): return None
    a=np.where(f,e(A),0).sum(1)[d]; b=np.where(f,e(B),0).sum(1)[d]; n=n[d]
    rng=np.random.default_rng(seed); K=int(np.ceil(len(d)/block)); st=rng.integers(0,max(1,len(d)-block+1),(nb,K)); ix=(st[...,None]+np.arange(block)).reshape(nb,-1)[:,:len(d)]; ix=np.minimum(ix,len(d)-1)
    g=100*(1-a[ix].sum(1)/b[ix].sum(1)); return a.sum()/n.sum(),b.sum()/n.sum(),100*(1-a.sum()/b.sum()),*np.percentile(g,[2.5,97.5]),len(d),int(n.sum())
