# The second recipe and its candidates (RULE.md). choose: python s2/second.py
import sys; sys.path.insert(0,'.'); from safe import *
class R2(Region):
    mix=slice(None)  # the models that are mixed; the first column of F is best match (elsewhere that is ECMWF 9 km, one of them)
    def rec2(s,v,cap=None,mid='mean',agree=None,coast=.3,guard=(.05,.2,.3),alone=0,tau=20,prior=4,c=1.,only=None):
        E=s.F[v];O=s.O[v];Best=E[:,:,0,:];E=E[:,:,s.mix,:];Rn,N,Mn,Ln=E.shape;don=~s.KA; W=s.weights(coast)
        if alone: W=W*(s.KM>alone)
        out=np.full((Rn,N,Ln),np.nan); err=np.full_like(E,np.nan)
        # which learning stations each place may use at all (never itself)
        use=don[None,:]&(s.KM>alone if alone else ~np.eye(N,dtype=bool)); memo=s.__dict__.setdefault('memo',{}).setdefault((v,alone,tau,prior),{})
        for r in range(Rn):
            for l in range(1,Ln): err[r,:,:,l]=E[r,:,:,l]-O[r+l][:,None]
        for r in range(Rn):
            for l in range(1,Ln):
                q=np.arange(0,r-l)
                if len(q)<8: continue
                if (r,l) not in memo:
                    w=np.exp(-(r-l-1-q)/tau); e=err[q][:,:,:,l]; g=np.isfinite(e); sw=(w[:,None,None]*g).sum(0); b=np.where(sw>0,(w[:,None,None]*np.nan_to_num(e)).sum(0)/(sw+prior),np.nan)
                    res=np.nan_to_num(e-b[None]); mse=(w[:,None,None]*g*res**2)[:,don].sum((0,1))/np.maximum((w[:,None,None]*g)[:,don].sum((0,1)),1e-9); L=[]
                    for m in range(Mn):
                        U=use&np.isfinite(b[:,m])[None]; B=np.where(U,b[None,:,m],np.nan); has=U.any(1); md=np.zeros(N); mn=md.copy(); sp=md.copy()
                        if has.any(): md[has]=np.nanmedian(B[has],1); mn[has]=np.nanmean(B[has],1); sp[has]=1.48*np.nanmedian(np.abs(B[has]-md[has,None]),1)
                        L.append((U,md,mn,sp))
                    memo[r,l]=(b,mse,L)
                b,mse,L=memo[r,l]; corr=np.zeros((N,Mn))
                for m,(U,md,mn,sp) in enumerate(L):
                    med=md if mid=='median' else mn; dev=np.where(U,b[None,:,m]-med[:,None],0)
                    if cap: lim=np.maximum(cap*sp,.2)[:,None]; dev=np.clip(dev,-lim,lim)
                    base=med
                    if agree: a0,a1=agree; share=(U&(np.sign(b[None,:,m])==np.sign(med)[:,None])).sum(1)/np.maximum(U.sum(1),1); base=med*np.clip((share-a0)/(a1-a0),0,1)
                    S=W*U; p=S.sum(1); near=(S*dev).sum(1)/(p+c); lam=p/(p+c)  # near stations speak for the middle too: their own errors are real there
                    corr[:,m]=lam*med+(1-lam)*base+near if agree else med+near
                x=E[r,:,:,l]-corr; z=np.isfinite(x)/np.where(mse>0,mse,1e9); out[r,:,l]=np.where(z.sum(1)>0,(z*np.nan_to_num(x)).sum(1)/np.maximum(z.sum(1),1e-12),np.nan)
        if not guard: return out
        a,bb,pull=guard; fin=out.copy(); eo=np.full((Rn,N,Ln),np.nan); eb=eo.copy()
        for r in range(Rn):
            for l in range(1,Ln): eo[r,:,l]=np.abs(out[r,:,l]-O[r+l]); eb[r,:,l]=np.abs(Best[r,:,l]-O[r+l])
        k=np.isfinite(eo)&np.isfinite(eb)
        for r in range(1,Rn):
            so=np.zeros(N);sb=np.zeros(N)
            for l in range(1,Ln):
                q=np.arange(0,r-l)
                if len(q): w=np.exp(-(r-l-1-q)/tau)[:,None]; so+=(w*np.where(k[q][:,:,l],eo[q][:,:,l],0)).sum(0); sb+=(w*np.where(k[q][:,:,l],eb[q][:,:,l],0)).sum(0)
            if sb[don].sum()<=0: continue
            n=sb[don].mean(); rg=(use*so).sum(1)/np.maximum((use*sb).sum(1),1e-9); ratio=((W*so).sum(1)+pull*n*rg)/((W*sb).sum(1)+pull*n); lam=np.clip((1-ratio-a)/(bb-a),0,1); fin[r]=Best[r]+lam[:,None]*(out[r]-Best[r])
        return fin
if __name__=='__main__':
    from concurrent.futures import ProcessPoolExecutor as PX
    RS={n:R2(f'{d}/places.json',f'{d}/open.npz') for n,d in(('India','in'),('Argentina','ar'),('S. Africa','sa'))}
    def ev(k):
        name,kw=k; row=[]
        for n,R in RS.items():
            S=np.where(~R.KA)[0]
            for alone in(0,200):
                w=m=0;g=[]
                for v in(0,1): b,x=R.tally(R.rec2(v,alone=alone,**kw),v,S,(28,61)); w+=int((x>1.05*b).sum()); m+=int((b>0).sum()); g.append(100*(1-x.sum()/b.sum()))
                row.append((100*w/m,*g))
        return name,row
    C=[('first',{}),('first, no safeguard',dict(coast=None,guard=None))]
    for sf,k0 in(('',{}),(' no guard',dict(guard=None)),(' no coast',dict(coast=None)),(' neither',dict(coast=None,guard=None))):
        for mid in('mean','median'):
            for cap in(None,1,1.5,2,3):
                for ag in(None,(.6,.9),(.5,.9),(.7,.9),(.6,.8),(.5,.8),(.7,.8)): C.append((f'{mid} cap {cap} agree {ag}{sf}',dict(cap=cap,mid=mid,agree=ag,**k0)))
    with PX(4) as ex: A=dict(ex.map(ev,C,chunksize=4))
    f=A['first']; G=lambda r,i:(r[i][1]+r[i][2])/2; T=[]
    for n,r in A.items():
        share=np.mean([x[0] for x in r]); cost=max(G(f,i)-G(r,i) for i in(0,2,4)); T.append((share,-np.mean([G(r,i) for i in(0,2,4)]),n,cost,r))
    T.sort(); best=min(t[0] for t in T if t[3]<=2); ok=[t for t in T if t[3]<=2 and t[0]<=best+1]; ok.sort(key=lambda t:t[1])
    fm=lambda t:f"{t[2]:44s} worse {t[0]:4.1f} % | gain {-t[1]:4.1f}, cost at most {t[3]:4.1f} | "+' '.join(f'{x[0]:.0f}%({x[1]:.0f},{x[2]:.0f})' for x in t[4])
    print('share worse by >5 %; then per region as it lies, lonely: share(gain highs, lows). India, Argentina, southern Africa'); 
    for n in('first','first, no safeguard'): print(fm(next(t for t in T if t[2]==n)))
    print('--- allowed (cost <= 2), smallest share first'); [print(fm(t)) for t in [t for t in T if t[3]<=2][:25]]
    print('--- CHOSEN:',fm(ok[0])); print('candidates',len(T))
