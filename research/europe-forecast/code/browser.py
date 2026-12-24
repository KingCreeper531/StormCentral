# the browser version: fixed weights for best match, ECMWF, its AI model and ICON, no airport corrections.
# Tuned and checked on February to 25 November only, each week predicted by weights fitted on the other weeks.
import sys; sys.path.insert(0,'scr')
from mix import *
from scipy.optimize import nnls
a=dict(np.load('w/daily.npz')); s=dict(np.load('w/season.npz')); src=[str(x) for x in a['src']]; I=src.index
def seam(F): # icon_seamless: D2, then EU, then global
    o=F[:,I('d2')].copy()
    for m in('eu','glo'): q=~np.isfinite(o); o[q]=F[:,I(m)][q]
    return o
ICON=np.isin(rec,['d2','eu'])
def rows(v,D):
    X=[];Y=[];T=[];E=[];S=[];K=[]
    F=a['F_'+v];O=a['O_'+v]; ic=seam(F)
    for r in range(0,50-D):
        X.append(np.stack([F[r,0,:,D],F[r,1,:,D],F[r,2,:,D],ic[r,:,D]],1)); Y.append(O[r,:,D]); T.append(np.full(270,239+r+D)); S.append(np.full(270,4))
    F=s['F_'+v];O=s['O_'+v]
    for r in range(239-7):
        ic=F[r,3,:,D] if D<=4 else np.full(270,np.nan)
        X.append(np.stack([F[r,0,:,D],F[r,1,:,D],F[r,2,:,D],ic],1)); Y.append(O[r,:,D]); T.append(np.full(270,r+D)); m=(41+r+D); S.append(np.full(270,0 if m<90 else 1 if m<151 else 2 if m<243 else 3))
    X=np.concatenate(X);Y=np.concatenate(Y);T=np.concatenate(T);S=np.concatenate(S); n=len(Y)//270; E=np.tile(el,n); K=np.tile(np.arange(270),n)
    use=3 if D==7 else 4; q=np.isfinite(X[:,:use]).all(1)&np.isfinite(Y); return X[q][:,:use],Y[q],T[q],S[q],E[q],K[q]
def fit(X,y,add=True,cap=None):
    d=y.mean() if add else 0; b=(X-y[:,None]).mean(0) if add else np.zeros(X.shape[1]); Z=X-b-y[:,None]; C=Z.T@Z/len(Z)+np.eye(X.shape[1])*.02
    L=np.linalg.cholesky(C).T; w,_=nnls(np.vstack([L,1e3*np.ones(len(C))]),np.r_[np.zeros(len(C)),1e3]); w/=w.sum(); return w,-(w@b)
def cv(X,y,T,add): 
    p=np.zeros(len(y)); wk=T//7
    for k in np.unique(wk):
        te=wk==k; tr=(wk<k-1)|(wk>k+1); w,c=fit(X[tr],y[tr],add); p[te]=X[te]@w+c
    return p
def gain(p,b,y,T,q,seed=0):
    e=np.abs(p-y);f=np.abs(b-y); d=np.unique(T[q]); 
    if len(d)<6: return '-'
    A=np.array([e[q&(T==x)].sum() for x in d]);B=np.array([f[q&(T==x)].sum() for x in d]); g=np.random.default_rng(seed); n=len(d); st=g.integers(0,max(1,n-2),(1000,int(np.ceil(n/3)))); ix=np.minimum((st[...,None]+np.arange(3)).reshape(1000,-1)[:,:n],n-1); r=100*(1-A[ix].sum(1)/B[ix].sum(1)); return f'{100*(1-A.sum()/B.sum()):.0f}({np.percentile(r,2.5):.0f},{np.percentile(r,97.5):.0f})'
N=['late winter','spring','summer','Sep','autumn']
if __name__=='__main__':
    W={}
    for v in('hi','lo'):
        print('==',v,'| gain in % by season, all / then above 500 m')
        for D in range(8):
            X,y,T,S,E,K=rows(v,D); b=X[:,0]
            for nm,ad in(('weights',False),('weights + constant',True)):
                p=cv(X,y,T,ad); w,c=fit(X,y,ad); W[(v,D,ad)]=(w,c)
                print(f'D{D} {nm.ljust(19)} w {np.round(w,2)} add {c:+.2f} |',' '.join(f'{N[k]} {gain(p,b,y,T,S==k)}' for k in range(5)),'| >500 m',gain(p,b,y,T,E>500),'| 300-500',gain(p,b,y,T,(E>300)&(E<=500)),'| below',gain(p,b,y,T,E<=300))
