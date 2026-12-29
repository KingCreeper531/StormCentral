"""Scores from table.npz. Every model against the same reference on the same cases, so that a short model isn't judged on other days."""
import sys;sys.path.insert(0,'code')
import numpy as np,json
from mscore import NAMES,LEADS,DAYS,ids,reg
Z=dict(np.load('data/models/table.npz'));O=Z.pop('obs'); J=dict(best_rrfs='Best match (RRFS, GFS)',best_hrrr='HRRR, then GFS',gem='GEM',mf='Meteo-France',icon='ICON all'); M={J.get(k) or NAMES[k]:v for k,v in Z.items()}
rng=np.random.default_rng(3)
def first(*a):
    o=a[0].copy()
    for b in a[1:]: o=np.where(np.isfinite(o),o,b)
    return o
# whole models as Open-Meteo joins them: the finest while it reaches
# the app's mix (lib/us-mix STEPS), highs with the fade in the cold, lows bare of height as far as the Blend goes (without the valley rule)
ST={1:((.776,.223,1.706),(1.02,0,-2.567)),2:((.844,.156,1.715),(1.021,0,-2.694)),3:((.871,.125,2.103),(1.02,0,-2.729)),5:((.863,.129,2.365),(1.03,0,-3.441)),7:((.918,.072,2.677),(1.033,0,-3.721))}
for nm,b in (('App mix with RRFS','Best match (RRFS, GFS)'),('App mix with HRRR','HRRR, then GFS')):
    A=np.full_like(M['Blend'],np.nan)
    for l,L in enumerate(LEADS):
        h,w=ST[L]; x=h[0]*M['Blend'][:,:,l,0]+h[1]*M[b][:,:,l,0]; f=np.clip(x/38,0,1) if L<=3 else 1
        A[:,:,l,0]=x+h[2]*f; A[:,:,l,1]=w[0]*M['Blend'][:,:,l,1]+w[2]; A[:,:,l,2]=M['Blend'][:,:,l,2]
        A[:,:,l,3]=.7*M['Blend'][:,:,l,3]+.3*M[b][:,:,l,3]
    M[nm]=A
V=['high','low','rain','wind']
def loss(a,o,v): return np.where(np.isfinite(a)&np.isfinite(o),((a>=.254)!=(o>=.254))*100. if v==2 else np.abs(a-o),np.nan)
G={'US':np.char.startswith(reg,'US'),'US West':reg=='US West','US Central':reg=='US Central','US East':reg=='US East','Canada':reg=='Canada','Europe':np.isin(reg,['France','Norway','Spain','Czechia','Poland','Switzerland','Austria','Ireland','Italy','UK','Sweden']),'France':reg=='France','Japan, Korea':np.isin(reg,['Japan','Korea']),'Australia':reg=='Australia'}
def table(g,v,names,ref='ECMWF 9km'):
    print(f"\n{g}: {V[v]} ({'% of days wrong' if v==2 else 'mph' if v==3 else 'F'}; difference to {ref} on the same cases, 90 % range)")
    for n in names:
        s=f'  {n:24}'
        for l in range(len(LEADS)):
            a=loss(M[n][:,G[g],l,v],O[:,G[g],l,v],v); r=loss(M[ref][:,G[g],l,v],O[:,G[g],l,v],v); ok=np.isfinite(a)&np.isfinite(r)
            if ok.sum()<60: s+=f" | d{LEADS[l]}      -             "; continue
            d=np.where(ok,a-r,0).sum(1); k=ok.sum(1); keep=k>0; d,k=d[keep],k[keep]; i=rng.integers(0,len(d),(1000,len(d))); b=d[i].sum(1)/k[i].sum(1)
            s+=f" | d{LEADS[l]} {a[ok].mean():5.2f} {d.sum()/k.sum():+5.2f} ({np.percentile(b,5):+.2f},{np.percentile(b,95):+.2f})"
        print(s)
if __name__=='__main__':
    US=['ECMWF 9km','ECMWF 25km','ECMWF AI','NOAA AI','NOAA AI ens','GFS','HRRR','RRFS','Blend','Best match (RRFS, GFS)','HRRR, then GFS','App mix with RRFS','App mix with HRRR','ICON','ICON AI','GEM','UKMO','Meteo-France','JMA','CMA']
    WORLD=['ECMWF 9km','ECMWF 25km','ECMWF AI','NOAA AI','NOAA AI ens','GFS','ICON all','ICON AI','GEM','UKMO','Meteo-France','JMA','CMA']
    for v in range(4): table('US',v,US)
    for g in ('US West','US Central','US East'):
        for v in (0,1,2): table(g,v,US)
    for g in ('Canada','Europe','France','Japan, Korea','Australia'):
        for v in (0,1,2): table(g,v,WORLD+(['RRFS','Best match (RRFS, GFS)','HRRR','HRRR, then GFS','Blend','App mix with RRFS'] if g=='Canada' else []))
    # southern Canada, inside the HRRR's map: today's plain best match there against what could be put in instead
    G['Canada inside HRRR']=G['Canada']&np.isfinite(M['HRRR'][:,:,0,0]).any(0); print(G['Canada inside HRRR'].sum(),'Canadian places inside the HRRR map')
    for v in (0,1,2): table('Canada inside HRRR',v,['Best match (RRFS, GFS)','RRFS','HRRR','HRRR, then GFS','Blend','App mix with RRFS','GEM','ECMWF 9km'],'Best match (RRFS, GFS)')
    # twins: how alike are the errors
    N=[n for n in WORLD+['Blend','RRFS'] ]; l=1; e={n:(M[n][:,G['US'],l,0]-O[:,G['US'],l,0]) for n in N}
    print('\nerrors of the high, day 2, US: correlation above 0.85')
    for i,a in enumerate(N):
        for b in N[i+1:]:
            ok=np.isfinite(e[a])&np.isfinite(e[b])
            if ok.sum()>500:
                c=np.corrcoef(e[a][ok],e[b][ok])[0,1]
                if c>.85: print(' ',a,b,round(c,2))
