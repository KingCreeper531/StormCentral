"""PLAN.md's scores."""
import json,os,datetime as dt,numpy as np,sys,collections
from zoneinfo import ZoneInfo
from scipy.interpolate import PchipInterpolator
Z=np.load('data/models/ca/pick.npz'); T=json.load(open('data/models/truth.json')); ids=[str(i) for i in Z['ids']]; el=Z['el']; lo=Z['lo']
reg=np.array([T[i]['region'] for i in ids])
from mfetch import DAYS
NAMES=dict(ecmwf_ifs='ECMWF 9km',ecmwf_ifs025='ECMWF 25km',ecmwf_aifs025_single='ECMWF AI',ncep_aigfs025='NOAA AI',ncep_hgefs025_ensemble_mean='NOAA AI ens',ncep_gfs013='GFS',ncep_hrrr_conus='HRRR',ncep_nbm_conus='Blend',ncep_rrfs_conus='RRFS',dwd_icon_global_native='ICON',dwd_aicon_global_native='ICON AI',dwd_icon_eu_native='ICON EU',cmc_gem_gdps_15km='GEM g',cmc_gem_rdps_10km='GEM r',cmc_gem_hrdps='GEM h',ukmo_global_deterministic_10km='UKMO',meteofrance_arpege_world025='ARPEGE',meteofrance_arpege_europe='ARPEGE EU',jma_gsm='JMA',cma_grapes_global='CMA')
LEADS=[1,2,3,5,7]
F=lambda c:c*1.8+32
off=np.round(lo/15).astype(int)  # local standard time, as the stations' day
def day(m,d):
    """place x lead x (high F, low F, rain mm, wind mph), hourly temperature made smooth between the steps"""
    f=f'data/models/ca/f/{m}_{d}.npz'; out=np.full((len(ids),len(LEADS),4),np.nan)
    if not os.path.exists(f): return out,None
    z=np.load(f)
    if 'none' in z.files: return out,None
    h=z['h']; shift=(Z[m+'_h']-np.where(np.isfinite(el),el,Z[m+'_h']))*.0065
    w=z['s'] if 's' in z.files else np.hypot(z['u'],z['v'])
    H=np.arange(0,int(h[-1])+1); hourly={}
    for n,a in (('t',z['t']),('w',w)):
        q=np.full((len(ids),len(H)),np.nan)
        for i in range(len(ids)):
            g=np.isfinite(a[i])
            if g.sum()>3: q[i]=np.where((H>=h[g][0])&(H<=h[g][-1]),PchipInterpolator(h[g],a[i][g],extrapolate=False)(H),np.nan)
        hourly[n]=q
    # rain: each step's amount spread evenly over it
    # each step's amount spread evenly over it. Rain has no hour 0, and the Blend's is six-hourly after 36.
    p=z['p']; hp=h if p.shape[1]==len(h) else h[1:] if p.shape[1]==len(h)-1 else np.r_[1:37,42:265:6] if m=='ncep_nbm_conus' and p.shape[1]==74 else None
    assert hp is not None,(m,d,p.shape,len(h))
    pr=np.zeros((len(ids),len(H))); pr[:]=np.nan; s=0
    for k,e in enumerate(hp.astype(int)):
        if e<len(H): pr[:,s+1:e+1]=(p[:,k]/(e-s))[:,None]
        s=e
    return hourly,pr
JOIN={'best_rrfs':['ncep_rrfs_conus','ncep_gfs013'],'best_hrrr':['ncep_hrrr_conus','ncep_gfs013'],'gem':['cmc_gem_hrdps','cmc_gem_rdps_10km','cmc_gem_gdps_15km'],'mf':['meteofrance_arpege_europe','meteofrance_arpege_world025'],'icon':['dwd_icon_eu_native','dwd_icon_global_native']}
def table(only=None):
    """every model, and the ones Open-Meteo joins hour by hour: the finest as far as it reaches, then the next"""
    out={}
    cache='data/models/ca/table.npz'
    names=[k[:-2] for k in Z.files if k.endswith('_i') and not k.startswith(('meteofrance_arpege_europe','dwd_icon_eu','cma','ncep_aigfs','ncep_hgefs'))]; joins={k:v for k,v in JOIN.items() if all(m in names for m in v)}
    for m in names+list(joins): out[m]=np.full((len(DAYS),len(ids),len(LEADS),4),np.nan)
    for j,d in enumerate(DAYS):
        got={}
        for m in names:
            hourly,pr=day(m,d)
            if pr is None: continue
            sh=(Z[m+'_h']-np.where(np.isfinite(el),el,Z[m+'_h']))*.0065
            got[m]=[hourly['t']+sh[:,None],pr,hourly['w']]
        for n,v in joins.items():
            if not all(m in got for m in v): continue
            size=max(got[m][0].shape[1] for m in v); q=[]
            for c in range(3):
                x=np.full((len(ids),size),np.nan)
                for m in v:
                    y=got[m][c]; x[:,:y.shape[1]]=np.where(np.isfinite(x[:,:y.shape[1]]),x[:,:y.shape[1]],y)
                q.append(x)
            got[n]=q
        for m,(tt,pr,ww) in got.items():
            A=out[m]
            for i in range(len(ids)):
                for l,L in enumerate(LEADS):
                    a=24*(L-1)-off[i]+(24 if off[i]>0 else 0); b=a+24
                    if b>=tt.shape[1]: continue
                    t=tt[i,a:b+1]; w=ww[i,a:b+1]; r=pr[i,a+1:b+1]
                    if np.isfinite(t).all(): A[j,i,l,:2]=F(t.max()),F(t.min())
                    if np.isfinite(r).all(): A[j,i,l,2]=r.sum()
                    if np.isfinite(w).all(): A[j,i,l,3]=w.mean()*2.23694
    for m in out: print(m,np.isfinite(out[m][...,0]).mean(axis=(0,1)).round(2),flush=True)
    O=np.full((len(DAYS),len(ids),len(LEADS),4),np.nan)
    for j,d in enumerate(DAYS):
        for i,s in enumerate(ids):
            for l,L in enumerate(LEADS):
                x=T[s]['d'].get(f"{d+dt.timedelta(int(L-1+(off[i]>0))):%Y%m%d}",{})
                O[j,i,l]=[F(x['TMAX']) if 'TMAX' in x else np.nan,F(x['TMIN']) if 'TMIN' in x else np.nan,x.get('PRCP',np.nan),x['AWND']*2.23694 if 'AWND' in x else np.nan]
    np.savez_compressed(cache,obs=O,**out)
if __name__=='__main__': table()
