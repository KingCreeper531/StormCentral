# rain again with measurements that reach into the proof days
import sys; sys.path.insert(0,'scr')
from mix import *
z=dict(np.load('w/daily.npz')); src=[str(s) for s in z['src']]; I=src.index; NOUK=[I(s) for s in 'ifs aifs eu glo d2 nor knmi dmi arp gem gfs aro'.split()]; SM=[I(s) for s in 'ifs aifs eu glo'.split()]
o=np.load('w/obs.npz'); ids=list(o['ids']); H=dict(np.load('w/hourly.npz')); LD=H['LD']; wet=o['wet'].copy(); OUT='ENNE ENWV ENHE ENSL EHDV ENQR EHHW ENUG ENDR EHFD EHKV ENUN LIVC ENSB'.split(); wet[[ids.index(k) for k in OUT]]=np.nan
G=np.load('w/dwd.npz')['G']; g=np.isfinite(G).any(1)
import datetime as dt; base=dt.date(2026,1,1)
def soft(m,thr,p=1.5): return np.where(np.isfinite(m),1/(1+(thr/np.maximum(m,1e-3))**p),np.nan)
def day(A,r,D,f): # local-day value of an hourly measurement
    out=np.full((len(r),270),np.nan)
    for a,x in enumerate(r):
        h0=((dt.date(2026,10,7)+dt.timedelta(int(x)))-base).days*24; n=min(193,A.shape[1]-h0); B=np.full((270,193),np.nan); B[:,:n]=A[:,h0:h0+n]; m=LD[x]==D; m[:,0]=False; q=np.where(m,B,np.nan); c=np.isfinite(q).sum(1)>=.9*m.sum(1); out[a]=np.where(c,f(q,axis=1),np.nan)
    return out
for per,(a,b) in (('choice, runs 27 Oct - 25 Nov',(20,49)),('proof',(50,76))):
    print('=====',per)
    for D in range(7):
        r=np.arange(a,b+1-D); x=np.maximum(z['F_pr'][r][:,:,:,D],0); w=day(wet,r,D,np.nanmax); rr=day(G,r,D,np.nansum)
        w=np.where(w>0,1.,w); l=[f'D{D}']; bs=soft(x[:,0],.25,1.); fm=np.nanmean(soft(x[:,NOUK],.25),1); sm=np.nanmean(soft(x[:,SM],.25),1)
        for nm,p in(('full',fm),('small',sm)): s=score(p,bs,w,True,kind='mse'); l.append(f'reports {nm} {s[0]:.3f} v {s[1]:.3f} = {s[2]:.0f}({s[3]:.0f},{s[4]:.0f})')
        l.append(f'wet {100*np.nanmean(w):.0f}% n={s[6]}')
        for t in(.25,1.,5.):
            s=score(np.nanmean(soft(x[:,NOUK],t),1),soft(x[:,0],t,1.),np.where(np.isfinite(rr),(rr>=t)*1.,np.nan),True,kind='mse'); l.append(f'DE>={t} {s[0]:.3f} v {s[1]:.3f} = {s[2]:.0f}({s[3]:.0f},{s[4]:.0f})')
        s=score(np.nanmedian(x[:,NOUK],1),x[:,0],rr,True); l.append(f'DE amount {s[0]:.2f} v {s[1]:.2f} = {s[2]:.0f}({s[3]:.0f},{s[4]:.0f}) n={s[6]}'); print(' | '.join(l))
