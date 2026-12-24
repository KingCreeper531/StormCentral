import gzip,numpy as np,eccodes as ec
def read(p):
    """NOAA's file -> 3500 x 7000 dBZ, -99 nothing; -999 can't see"""
    g=ec.codes_new_from_message(gzip.open(p).read()); v=ec.codes_get_values(g).reshape(3500,7000).astype(np.float32); ec.codes_release(g); return np.where(v<=-998,-999,np.where(v<=-90,-99,v))
def at(v,la,lo): j=np.rint((54.995-la)/.01).astype(int); i=np.rint((lo+129.995)/.01).astype(int); return v[np.clip(j,0,3499),np.clip(i,0,6999)]
def lev(u): u=np.asarray(u); return np.where(u==255,np.nan,np.where(u<66,-99.,u/2.-33))
def within(m,km):
    """where there is a true cell of m within so many km, by real distances: one degree of latitude after the other"""
    from scipy.ndimage import distance_transform_edt as edt
    out=np.zeros(m.shape,bool); p=int(np.ceil(km/1.112))+1
    for a in range(0,m.shape[0],100):
        t,e=max(0,a-p),min(m.shape[0],a+100+p); q=m[t:e]
        if q.any(): out[a:a+100]=(edt(~q,sampling=(1.112,1.112*np.cos(np.radians(54.995-(a+50)/100))))<=km)[a-t:a-t+100]
    return out
def disk(km,lat):
    """the cells within so many km of one, as a pattern"""
    c=1.112*np.cos(np.radians(lat)); r,s=int(km/1.112),int(km/c); y,x=np.mgrid[-r:r+1,-s:s+1]; return (y*1.112)**2+(x*c)**2<=km*km
