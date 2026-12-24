"""Equal area scoring: at the same share of the map flagged, how many reports are caught. Whole cases are drawn for the range."""
import numpy as np
NB=20000
def prep(F,V):
    """F: maps per case, V: values at the reports per case -> histograms per case and report bins"""
    top=max(max(float(f.max()) for f in F),max((float(v.max()) for v in V if v.size),default=0),1e-6); b=lambda x:np.minimum(NB-1,(np.maximum(x,0)/top*(NB-1)).astype(int)); H=np.array([np.bincount(b(f).ravel(),minlength=NB) for f in F],float); return H,[b(v) for v in V]
def caught(P,idx,areas):
    H,V=P; h=H[idx].sum(0); n=h.sum(); above=n-np.cumsum(h)            # cells in higher bins
    v=np.concatenate([V[i] for i in idx]); 
    if not v.size: return np.full(len(areas),np.nan)
    # share of a report's own bin that would fit: counts ties fairly
    up=above[v]/n; own=np.maximum(h[v],1)/n; return np.array([np.where(v>0,np.clip((a-up)/own,0,1),0).mean() for a in areas])
def table(prepd,names,ref,areas,ncase,extra=lambda n:"",draws=1000,seed=3,out=print):
    rng=np.random.default_rng(seed); I=np.arange(ncase); dr=[rng.integers(0,ncase,ncase) for _ in range(draws)]; base=caught(prepd[ref],I,areas); bd=np.array([np.nanmean(caught(prepd[ref],d,areas)) for d in dr]); res={}
    for n in names:
        r=caught(prepd[n],I,areas); q=np.array([np.nanmean(caught(prepd[n],d,areas)) for d in dr])-bd; per=[(np.nanmean(caught(prepd[n],[i],areas)),np.nanmean(caught(prepd[ref],[i],areas))) for i in I]; lo,hi=100*np.percentile(q,[2.5,97.5]); res[n]=(r,100*(r.mean()-base.mean()),lo,hi)
        out(f"{n:16s} "+" ".join(f"{a*100:g}%:{x*100:4.1f}" for a,x in zip(areas,r))+f" | mean {r.mean()*100:.1f}, against {ref} {100*(r.mean()-base.mean()):+.1f} ({lo:+.1f} to {hi:+.1f}), better/worse in {sum(a>b+1e-9 for a,b in per)}/{sum(a<b-1e-9 for a,b in per)} cases"+extra(n))
    return res
