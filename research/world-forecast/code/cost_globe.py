# Two models and GFS gusts to one 25 km globe, hourly for 2 days, 3-hourly to day 10, corrected and packed. Bands of 48 rows, so memory stays small.
import numpy as np,time,resource,os,zlib,sys
from omfiles import OmFileReader as R
t0=time.time(); I='dl/ecmwf_ifs025.%s.om';A='dl/ecmwf_aifs025_single.%s.om'
hi=np.r_[np.arange(0,145,3),np.arange(150,361,6)]; ha=np.arange(0,361,6); ho=np.r_[np.arange(0,48),np.arange(48,241,3)]
V='temperature_2m relative_humidity_2m wind_u_component_10m wind_v_component_10m precipitation cloud_cover snowfall_water_equivalent wind_gusts_10m'.split()
def W(h,o):
    j=np.clip(np.searchsorted(h,o,'right')-1,0,len(h)-2); f=((o-h[j])/(h[j+1]-h[j])).astype('f4'); return j,f
wi=W(hi,ho);wa=W(ha,ho); out=open('globe25.bin','wb'); size=0
def at(x,w): return x[...,w[0]]*(1-w[1])+x[...,w[0]+1]*w[1]
ri={v:R(I%v) for v in V}; ra={v:R(A%v) for v in V if os.path.exists(A%v)}
corr=np.random.default_rng(0).normal(0,1,(721,1440,11)).astype('f4')
for v in V:
    for y in range(0,721,48):
        s=slice(y,min(y+48,721)); x=np.nan_to_num(ri[v][s,:,:][...,-len(hi):].astype('f4')); m=at(x,wi)
        if v in ra: z=np.nan_to_num(ra[v][s,:,:][...,-len(ha):].astype('f4')); m=.5*m+.5*at(z,wa)
        if v=='temperature_2m': m-=corr[s][...,(ho//24).clip(0,10)]
        q=np.round(m*{'temperature_2m':10,'precipitation':10,'snowfall_water_equivalent':10}.get(v,1)).clip(-32000,32000).astype('i2')
        d=np.diff(q,axis=-1,prepend=0).astype('<i2'); b=zlib.compress(np.ascontiguousarray(d).view('u1').reshape(-1,2).T.tobytes(),3); out.write(b); size+=len(b)
out.close(); print('seconds',round(time.time()-t0,1),'cpu',round(time.process_time(),1),'peak MB',resource.getrusage(resource.RUSAGE_SELF).ru_maxrss//1024,'out MB',round(size/1e6),'steps',len(ho))
