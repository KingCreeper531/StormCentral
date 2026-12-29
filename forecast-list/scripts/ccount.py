"""Scores from table.npz. Every model against the same reference on the same cases, so that a short model isn't judged on other days."""
import sys;sys.path.insert(0,'code')
import numpy as np,json
from cscore import NAMES,LEADS,DAYS,ids,reg
Z=dict(np.load('data/models/ca/table.npz'));O=Z.pop('obs'); J=dict(best_rrfs='Best match (RRFS, GFS)',best_hrrr='HRRR, then GFS',gem='GEM',mf='Meteo-France',icon='ICON all'); M={J.get(k) or NAMES[k]:v for k,v in Z.items()}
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
G['CA']=reg=='Canada'
G['East']=G['CA']&(np.array([float(x) for x in __import__('cscore').lo])>-90); G['West']=G['CA']&~G['East']
N=['Best match (RRFS, GFS)','HRRR, then GFS','Blend','App mix with RRFS','GEM','ECMWF 9km','ECMWF 25km','ECMWF AI','ICON','ICON AI','GFS','UKMO','ARPEGE','JMA']
for v in (0,1,2): table('CA',v,N,'Best match (RRFS, GFS)')
for g in('East','West'):
    for v in(0,1): table(g,v,N,'Best match (RRFS, GFS)')
