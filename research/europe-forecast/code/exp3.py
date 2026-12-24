# rain: chance (Brier score) and amount against gauges; and against "rain in the airport report"
import sys; sys.path.insert(0,'scr')
from mix import *
z=dict(np.load('w/daily.npz')); src=list(z['src']); I=src.index; FIRST=int(sys.argv[1]);LAST=int(sys.argv[2]);TF=int(sys.argv[3]) if len(sys.argv)>3 else 0
g=np.load('w/ghcnd.npz',allow_pickle=True); cid=np.array([m[:2] for m in g['PRCP_id']]); P=z['gauge']
NOUK=[I(s) for s in 'ifs aifs eu glo d2 nor knmi dmi arp gem gfs aro'.split()]
W={k:z[k] for k in('p00','p06','pm18')}; off={}
for c in sorted(set(cid)-{''}):
    s=np.where(cid==c)[0]; b=[]
    for k,w in W.items():
        m=np.nanmean(w[:48][:,NOUK][:,:,s,1],1); o=P[:48][:,s,1]; q=np.isfinite(m)&np.isfinite(o); b.append((np.corrcoef(np.sqrt(np.maximum(m[q],0)),np.sqrt(o[q]))[0,1] if q.sum()>30 else -1,k))
    off[c]=max(b)
print({c:(k,round(float(r),2)) for c,(r,k) in off.items()})
F=np.full_like(W['p00'],np.nan)
for c,(r,k) in off.items(): F[:,:,cid==c]=W[k][:,:,cid==c]
F=np.maximum(F,0)
def brier(p,o,q): return (p-o)**2
for thr in(.25,1.,10.):
    print('== day with rain >=',thr,'mm'); 
    for D in range(0,7):
        r=np.arange(max(FIRST,TF-D),LAST+1-D)
        if len(r)<3: continue
        x=F[r][:,:,:,D]; o=P[r][:,:,D]; O=np.where(np.isfinite(o),(o>=thr)*1.,np.nan)
        m=x[:,NOUK]; n=np.isfinite(m).sum(1); frac=np.where(n>=3,np.nanmean(np.where(np.isfinite(m),(m>=thr)*1.,np.nan),1),np.nan)
        # soft count: how far each model is above or below the threshold
        soft=np.nanmean(np.where(np.isfinite(m),1/(1+(thr/np.maximum(m,1e-3))**1.5),np.nan),1)
        yes=np.where(np.isfinite(x[:,0]),(x[:,0]>=thr)*1.,np.nan); ys=np.where(np.isfinite(x[:,0]),1/(1+(thr/np.maximum(x[:,0],1e-3))**1.),np.nan)
        base=np.nanmean(O)
        q=np.isfinite(ys)&np.isfinite(O)&np.isfinite(soft)
        f=lambda p:np.nanmean((p-O)[q]**2); s=score(soft,ys,O,True,kind='mse')
        print(f' D{D} rain on {base*100:.0f}% | Brier: always the average {f(base*np.ones_like(O)):.3f}, best yes/no {f(yes):.3f}, best softened {f(ys):.3f}, share of models {f(frac):.3f}, softened share {f(soft):.3f} | gain on best softened {s[2]:.0f}% ({s[3]:.0f},{s[4]:.0f}) n={s[6]}')
print('== amount, mean abs error mm'); 
for D in range(0,7):
    r=np.arange(max(FIRST,TF-D),LAST+1-D)
    if len(r)<3: continue
    x=F[r][:,:,:,D]; o=P[r][:,:,D]; m=x[:,NOUK]; 
    for nm,a in(('mean',np.nanmean(m,1)),('median',np.nanmedian(m,1))):
        s=score(a,x[:,0],o,True); print(f' D{D} {nm} best {s[1]:.2f} mix {s[0]:.2f} gain {s[2]:.0f}% ({s[3]:.0f},{s[4]:.0f}); total rain mix/measured {np.nansum(np.where(np.isfinite(o),a,np.nan))/np.nansum(np.where(np.isfinite(a),o,np.nan)):.2f}',end=';')
    print()
