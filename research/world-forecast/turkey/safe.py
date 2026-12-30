# The safeguard's candidates, on learning stations that don't use their own measurements, open days only.
import json,numpy as np,sys; from scipy import ndimage; from omfiles import OmFileReader as OF
_H=OF('static/ecmwf_aifs025_single.om')[:]; _s=~np.isfinite(_H)|(_H<=-999); _l,_=ndimage.label(_s); _b=np.bincount(_l.ravel())[1:]; _s=_l==1+_b.argmax(); _J,_I=np.where(_s); _la=np.radians(-90+.25*_J); _lo=np.radians(-180+.25*_I)
def sea_km(P):
    o=[]
    for p in P:
        a,b=np.radians(p['lat']),np.radians(p['lon']); o.append(6371*np.arccos(np.clip(np.sin(a)*np.sin(_la)+np.cos(a)*np.cos(_la)*np.cos(b-_lo),-1,1)).min())
    return np.array(o)
class Region:
    def __init__(s,places,data):
        s.P=json.load(open(places))['P']; z=np.load(data); s.F,s.O=z['F'],z['O']; P=s.P; s.N=len(P); la=np.radians([p['lat'] for p in P]); lo=np.radians([p['lon'] for p in P]); s.el=np.array([p['el'] for p in P]); s.KA=np.array([p['kept_away'] for p in P]); s.sea=sea_km(P)
        s.KM=6371*np.arccos(np.clip(np.sin(la)[:,None]*np.sin(la)+np.cos(la)[:,None]*np.cos(la)*np.cos(lo[:,None]-lo),-1,1))
    def weights(s,coast=None):
        W=np.exp(-(s.KM/300)**2)*np.exp(-((s.el[:,None]-s.el)/200)**2)*(~s.KA)[None,:]; np.fill_diagonal(W,0)
        if coast: c=np.exp(-s.sea/60); W=W*np.exp(-((c[:,None]-c)/coast)**2)
        return W
    def recipe(s,v,coast=None,guard=None,tau=20,prior=4,c=1.):
        """guard=(gain at which the place keeps best match, gain from which it gets all of ours, how far one looks, in km-scale weights' pull)"""
        E=s.F[v];O=s.O[v]; Rn,_,Mn,Ln=E.shape; don=~s.KA; W=s.weights(coast); out=np.full((Rn,s.N,Ln),np.nan); err=np.full_like(E,np.nan)
        for r in range(Rn):
            for l in range(1,Ln): err[r,:,:,l]=E[r,:,:,l]-O[r+l][:,None]
        for r in range(Rn):
            for l in range(1,Ln):
                q=np.arange(0,r-l)
                if len(q)<8: continue
                w=np.exp(-(r-l-1-q)/tau); e=err[q][:,:,:,l]; g=np.isfinite(e); sw=(w[:,None,None]*g).sum(0); b=np.where(sw>0,(w[:,None,None]*np.nan_to_num(e)).sum(0)/(sw+prior),np.nan); ok=np.isfinite(b)&don[:,None]
                mean=np.array([np.nanmean(b[ok[:,m],m]) if ok[:,m].any() else 0. for m in range(Mn)]); S=W[:,:,None]*ok[None]; x=E[r,:,:,l]-(mean+(S*np.nan_to_num(b-mean)).sum(1)/(S.sum(1)+c))
                res=np.nan_to_num(e-b[None]); mse=(w[:,None,None]*g*res**2)[:,don].sum((0,1))/np.maximum((w[:,None,None]*g)[:,don].sum((0,1)),1e-9); z=np.isfinite(x)/np.where(mse>0,mse,1e9); out[r,:,l]=np.where(z.sum(1)>0,(z*np.nan_to_num(x)).sum(1)/np.maximum(z.sum(1),1e-12),np.nan)
        if not guard: return out
        a,bb,pull=guard; fin=out.copy(); W2=W
        # past errors of ours and of best match at the learning stations, all days ahead together
        eo=np.full((Rn,s.N,Ln),np.nan); ebm=eo.copy()
        for r in range(Rn):
            for l in range(1,Ln): eo[r,:,l]=np.abs(out[r,:,l]-O[r+l]); ebm[r,:,l]=np.abs(err[r,:,0,l])
        k=np.isfinite(eo)&np.isfinite(ebm)
        for r in range(Rn):
            so=np.zeros(s.N); sb=np.zeros(s.N)
            for l in range(1,Ln):
                q=np.arange(0,r-l)
                if len(q): w=np.exp(-(r-l-1-q)/tau)[:,None]; so+=(w*np.where(k[q][:,:,l],eo[q][:,:,l],0)).sum(0); sb+=(w*np.where(k[q][:,:,l],ebm[q][:,:,l],0)).sum(0)
            if sb[don].sum()<=0: continue
            n=sb[don].mean(); rg=so[don].sum()/sb[don].sum()   # the region's ratio pulls where few stations are near
            ratio=((W2*so).sum(1)+pull*n*rg)/((W2*sb).sum(1)+pull*n); lam=np.clip((1-ratio-a)/(bb-a),0,1); fin[r]=E[r,:,0,:]+lam[:,None]*(out[r]-E[r,:,0,:]) if r>0 else out[r]
        return fin
    def tally(s,X,v,S,days,leads=(1,3,5,7)):
        """error of best match and of X at each station over the target days"""
        b=np.zeros(s.N);x=np.zeros(s.N)
        for l in leads:
            for r in range(s.F.shape[1]):
                if days[0]<=r+l<=days[1] and r+l<s.O.shape[1]:
                    o=s.O[v,r+l]; p=s.F[v,r,:,0,l]; y=X[r,:,l]; q=np.isfinite(o)&np.isfinite(p)&np.isfinite(y); b[q]+=np.abs(p-o)[q]; x[q]+=np.abs(y-o)[q]
        return b[S],x[S]
if __name__=='__main__':
    RS={'India':Region('in/places.json','in/open.npz'),'Argentina':Region('ar/places.json','ar/open.npz')}
    for n,R in RS.items(): print(n,'learning stations',(~R.KA).sum(),'within 60 km of the sea',(R.sea[~R.KA]<60).sum())
    def show(name,**k):
        t=[];tot=0
        for n,R in RS.items():
            S=np.where(~R.KA)[0]; w=0;m=0;g=[]
            for v in(0,1):
                b,x=R.tally(R.recipe(v,**k),v,S,(29,61)); w+=(x>1.05*b).sum(); m+=(b>0).sum(); g.append(100*(1-x.sum()/b.sum()))
            tot+=100*w/m; t.append(f'{n}: worse by >5 % {w} of {m} ({100*w/m:.0f} %), gain highs {g[0]:.1f} lows {g[1]:.1f}')
        print(f'{name:34s}',' | '.join(t),f'| sum of shares {tot:.0f}',flush=True)
    show('none')
    for c in(.3,.5,.8): show(f'coast {c}',coast=c)
    G=[(0,.1,1.),(0,.1,.3),(0,.2,1.),(0,.2,.3),(.05,.2,.3),(0,.3,.3),(0,.1,.1)]
    for g in G: show(f'guard {g}',guard=g)
    for c in(.3,.5):
        for g in((0,.1,.3),(0,.2,.3),(.05,.2,.3)): show(f'coast {c} guard {g}',coast=c,guard=g)
