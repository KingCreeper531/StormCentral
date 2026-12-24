# exactly what the app's engine would do: hours blended first (ICON, ECMWF's AI model, ECMWF), then the day's high/low from the blend and from best match
import sys; sys.path.insert(0,'scr')
import numpy as np,json,os,datetime as dt,warnings; warnings.filterwarnings('ignore')
from concurrent.futures import ProcessPoolExecutor as P
SH=np.array([[.65,.2,.15],[.65,.2,.15],[.45,.35,.2],[.4,.45,.15],[.4,.45,.15],[.25,.5,.25],[.25,.5,.25],[0,.75,.25]])  # icon, aifs, ifs by whole days after now
lead=np.minimum(np.arange(193)//24,7); WH=SH[lead].T   # 3 x 193
def blend(ic,ai,if_):
    A=np.stack([ic,ai,if_]); w=WH[:,None]*np.isfinite(A); s=w.sum(0); n=np.isfinite(A).sum(0); return np.where((n>=2),np.nansum(np.where(np.isfinite(A),A,0)*w,0)/np.maximum(s,1e-9),np.nan)
def ext(T,LD):
    hi=np.full((T.shape[0],8),np.nan,np.float32);lo=hi.copy()
    for D in range(8):
        m=LD==D; B=np.where(m,T,np.nan); ok=np.isfinite(B).sum(1)>=m.sum(1); hi[:,D]=np.where(ok,np.nanmax(B,1),np.nan); lo[:,D]=np.where(ok,np.nanmin(B,1),np.nan)
    return hi,lo
def season_day(k):
    import season as S; from build import hourly
    d=S.days[k]; H={}
    for s in('ifs','aifs','iconeu'):
        f=f'w/dyn/{s}_{d:%Y%m%d}.npz'
        if not os.path.exists(f): return k,None
        z=np.load(f); hc=S.HC[s]; dz=np.where(hc<=-999,0,hc-S.EL)*.0065; t=z['2t']-273.15 if s=='ifs' else z['temperature_2m']; H[s]=hourly(z['h'],t,'t')+dz[:,None]
    good=(S.HC['iconeu']>-999)&(np.abs(S.HC['iconeu']-S.EL)<100); H['iconeu'][~good]=np.nan
    B=blend(H['iconeu'],H['aifs'],H['ifs']); return k,(ext(B,S.LD[k]),B[:,::3].astype(np.float32))
if __name__=='__main__':
    h=dict(np.load('w/hourly.npz')); F=h['F_t']; SRC=['best','ifs','aifs','eu','glo','d2']; ic=F[:,5].copy()
    for m in(3,4): q=~np.isfinite(ic); ic[q]=F[:,m][q]
    A={n:np.full((77,270,8),np.nan,np.float32) for n in('hi','lo')}; HB=np.full((77,270,65),np.nan,np.float32)
    for r in range(77):
        B=blend(ic[r],F[r,2],F[r,1]); A['hi'][r],A['lo'][r]=ext(B,h['LD'][r]); HB[r]=B[:,::3]
    S={n:np.full((239,270,8),np.nan,np.float32) for n in('hi','lo')}
    with P(4) as ex:
        for k,o in ex.map(season_day,range(239)):
            if o: S['hi'][k],S['lo'][k]=o[0]
    np.savez('w/engine.npz',a_hi=A['hi'],a_lo=A['lo'],s_hi=S['hi'],s_lo=S['lo'],hb=HB); print(np.isfinite(S['hi'][:,:,1]).any(1).sum(),np.isfinite(A['hi'][:,:,6]).any(1).sum())
