# tier A: everything on one hourly axis (hours 0..192 after 00 UTC), then the replayed best match
import sys; sys.path.insert(0,'scr')
import numpy as np,json,os,datetime as dt
from scipy.interpolate import PchipInterpolator,CubicSpline
from concurrent.futures import ProcessPoolExecutor as P
st=json.load(open('w/sel.json')); BM=json.load(open('w/cells.json'))['best_match']; EL=np.array([c[2] for c in BM]); NS=len(st); H=np.arange(193.)
SH={'ifs':'ecmwf_ifs','aifs':'ecmwf_aifs025_single','eu':'dwd_icon_eu_native','glo':'dwd_icon_global_native','d2':'dwd_icon_d2_native','uk2':'ukmo_uk_deterministic_2km','ukg':'ukmo_global_deterministic_10km','nor':'metno_nordic_pp','knmi':'knmi_harmonie_arome_netherlands','dmi':'dmi_harmonie_arome_europe','arp':'meteofrance_arpege_europe','gem':'cmc_gem_gdps_15km','gfs':'ncep_gfs013','aro':'meteofrance_arome_france_hd'}
def idx(m): return json.load(open(f'w/static/idx_{m}.json'))
def recipe():
    from grid import grid
    out=[]
    for k,(la,lo,el,_) in enumerate(BM):
        r=None
        for s in('d2','uk2','nor','knmi','dmi','eu','ifs','aro'):
            c=idx(SH[s])[k]
            if not c: continue
            g=grid(SH[s])
            if hasattr(g,'p'): x,y=g.p(la,lo); fx=(x-g.x0)/g.dx; fy=(y-g.y0)/g.dy; e=max(abs(fx-round(fx)),abs(fy-round(fy)))
            elif hasattr(g,'nx'): r_=np.abs(g.lat-la).argmin(); f=(lo%360)/(360/g.nx[r_]); e=abs(f-round(f))+abs(g.lat[r_]-la)/.07
            elif hasattr(g,'lat'): i=g.ix(la,lo)[1]; e=(abs(g.lat[i]-la)+abs(g.lon[i]-lo))/.02
            else: fx=(lo-g.b)/g.dx; fy=(la-g.a)/g.dy; e=max(abs(fx-round(fx)),abs(fy-round(fy)))
            if e<.03: r=s; break
        out.append(r)
    return out
SEQ={'d2':['d2','eu','glo','ifs'],'eu':['eu','glo','ifs'],'uk2':['uk2','ukg','ifs'],'nor':['nor','ifs'],'knmi':['knmi','ifs'],'dmi':['dmi','ifs'],'ifs':['ifs'],'aro':['aro','arp','ifs']}
def hourly(h,a,kind):
    """rows=stations; kind t: smooth, l: linear, p: sum over the step spread evenly (value at hour x = the hour before x)"""
    o=np.full((a.shape[0],193),np.nan,np.float32)
    for k in range(a.shape[0]):
        y=a[k]; q=np.isfinite(y)
        if q.sum()<3: continue
        x=h[q];v=y[q]; r=(H>=x[0])&(H<=x[-1])
        if kind=='p':
            st_=np.diff(np.concatenate([[x[0]-(x[1]-x[0])],x])); j=np.searchsorted(x,H[r]); o[k,r]=(v/np.maximum(st_,1))[j]
        elif np.all(np.diff(x)==1): o[k,r]=v[np.searchsorted(x,H[r])]
        elif kind=='t': o[k,r]=CubicSpline(x,v)(H[r])
        else: o[k,r]=np.interp(H[r],x,v)
    return o
def load(s,d):
    f=f'w/run/{SH[s]}_{d:%Y%m%d}.npz'
    if not os.path.exists(f): return None
    z=np.load(f); h=z['h']; o={}
    c=idx(SH[s]); hc=np.array([x[2] if x else np.nan for x in c]); dz=np.where(hc<=-999,0,hc-EL)
    o['t']=hourly(h,z['temperature_2m'],'t')+(dz*.0065)[:,None]
    if 'temperature_2m_max' in z: 
        for a,b in(('tx','temperature_2m_max'),('tn','temperature_2m_min')): o[a]=(z[b]+(dz*.0065)[:,None]); 
        o['hx']=h
    if 'wind_speed_10m' in z: o['w']=hourly(h,z['wind_speed_10m'],'l')
    elif 'wind_u_component_10m' in z: o['w']=np.hypot(hourly(h,z['wind_u_component_10m'],'l'),hourly(h,z['wind_v_component_10m'],'l'))
    if 'wind_gusts_10m' in z: o['g']=hourly(h,z['wind_gusts_10m'],'l')
    if 'precipitation' in z: o['p']=hourly(h,z['precipitation'],'p')
    if 'cloud_cover' in z: o['c']=hourly(h,z['cloud_cover'],'l')/100
    return o
def day(d):
    F={s:load(s,d) for s in SH}; rc=json.load(open('w/recipe.json')); O={}
    for v in 'twgpc':
        A=np.full((len(SH)+1,NS,193),np.nan,np.float32)
        for i,s in enumerate(SH):
            if F[s] and v in F[s]: A[i+1]=F[s][v]
        for k,r in enumerate(rc):
            if any(F[s] is None for s in SEQ[r or 'eu']): continue
            for s in SEQ[r or 'eu']:
                if F[s] and v in F[s]: x=F[s][v][k]; q=~np.isfinite(A[0,k]); A[0,k,q]=x[q]
        O[v]=A
    if F['ifs']:
        O['ifs_hx']=F['ifs']['hx']; O['ifs_tx']=F['ifs']['tx']; O['ifs_tn']=F['ifs']['tn']
    np.savez(f'w/day/{d:%Y%m%d}.npz',**O); return d,{s:F[s] is not None for s in SH}
if __name__=='__main__':
    os.makedirs('w/day',exist_ok=True)
    rc=recipe(); json.dump(rc,open('w/recipe.json','w')); import collections; print(collections.Counter(rc))
    a,b=int(sys.argv[1]),int(sys.argv[2]); D=[dt.date(2026,10,7)+dt.timedelta(k) for k in range(a,b)]; D=[d for d in D if not os.path.exists(f'w/day/{d:%Y%m%d}.npz')]
    with P(3) as ex:
        for d,m in ex.map(day,D): print(d,[s for s in m if not m[s]],flush=True)
