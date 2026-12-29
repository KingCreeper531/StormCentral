import json,numpy as np
D=json.load(open('in/places.json')); P=D['P']; N=len(P); la=np.radians([p['lat'] for p in P]); lo=np.radians([p['lon'] for p in P]); el=np.array([p['el'] for p in P]); KA=np.array([p['kept_away'] for p in P])
KM=6371*np.arccos(np.clip(np.sin(la)[:,None]*np.sin(la)+np.cos(la)[:,None]*np.cos(la)*np.cos(lo[:,None]-lo),-1,1)); DH=np.abs(el[:,None]-el)
def recipe(F,O,v,tau=20,prior=4,L=300,dz=200,c=1.,back=1.,power=2,members=(0,1,2,3),donors=None,weights='inverse',own=False,flat=0.):
    """forecast [run,station,lead] for quantity v. Donors: stations whose measurements may be used; a station never uses its own unless own."""
    E=F[v]; Rn,_,Mn,Ln=E.shape; don=~KA if donors is None else donors; mem=list(members)
    W=np.exp(-(KM/L)**2)*np.exp(-(DH/dz)**2)*don[None,:]
    if not own: np.fill_diagonal(W,0)
    T=np.arange(Ln); out=np.full((Rn,N,Ln),np.nan); err=np.full_like(E,np.nan)
    for r in range(Rn):
        for l in range(1,Ln): err[r,:,:,l]=E[r,:,:,l]-O[v,r+l][:,None]
    for r in range(Rn):
        for l in range(1,Ln):
            q=np.arange(0,r-l) # target day q+l < r : over before the run began, everywhere east of Greenwich
            if len(q)<8: continue
            w=np.exp(-(r-l-1-q)/tau); e=err[q][:,:,mem,l]; g=np.isfinite(e); sw=(w[:,None,None]*g).sum(0); b=np.where(sw>0,(w[:,None,None]*np.nan_to_num(e)).sum(0)/(sw+prior),np.nan) # [station,model]
            ok=np.isfinite(b)&don[:,None]; mean=np.array([np.nanmean(b[ok[:,m],m]) if ok[:,m].any() else 0. for m in range(len(mem))])*back
            S=W[:,:,None]*ok[None]; corr=mean+(S*np.nan_to_num(b-mean)).sum(1)/(S.sum(1)+c)
            x=E[r,:,:,l][:,mem]-corr
            if weights=='equal': m=np.ones(len(mem))
            else: # by the fading squared error of each model after taking out each donor's own mean error
                res=np.nan_to_num(e-b[None]); mse=(w[:,None,None]*g*res**2)[:,don].sum((0,1))/np.maximum((w[:,None,None]*g)[:,don].sum((0,1)),1e-9); m=1/np.where(mse>0,mse,1e9)
            z=np.isfinite(x)*m; out[r,:,l]=np.where(z.sum(1)>0,(z*np.nan_to_num(x)).sum(1)/np.maximum(z.sum(1),1e-12),np.nan)
    return out
def score(X,F,O,v,stations,leads,runs,B=2000,seed=0):
    b=np.zeros(200);x=np.zeros(200);n=np.zeros(200)
    for l in leads:
        for r in runs:
            if r+l>=O.shape[1]: continue
            o=O[v,r+l][stations]; p=F[v,r][stations][:,0,l]; y=X[r][stations][:,l]; q=np.isfinite(o)&np.isfinite(p)&np.isfinite(y); b[r+l]+=np.abs(p-o)[q].sum(); x[r+l]+=np.abs(y-o)[q].sum(); n[r+l]+=q.sum()
    k=np.where(n>0)[0]
    if len(k)<3: return None
    k=np.arange(k[0],k[-1]+1); nb=int(np.ceil(len(k)/3)); s=np.random.default_rng(seed).integers(0,len(k),(B,nb)); i=k[((s[:,:,None]+np.arange(3)).reshape(B,-1)[:,:len(k)])%len(k)]; g=100*(1-x[i].sum(1)/b[i].sum(1))
    return dict(best=b.sum()/n.sum(),ours=x.sum()/n.sum(),gain=100*(1-x.sum()/b.sum()),lo=np.percentile(g,2.5),hi=np.percentile(g,97.5),n=int(n.sum()),days=len(k))
