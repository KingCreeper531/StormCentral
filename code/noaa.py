import gzip,numpy as np,eccodes as ec
def read(p):
    """NOAA's file -> 3500 x 7000 dBZ, -99 nothing; -999 can't see"""
    g=ec.codes_new_from_message(gzip.open(p).read()); v=ec.codes_get_values(g).reshape(3500,7000).astype(np.float32); ec.codes_release(g); return np.where(v<=-998,-999,np.where(v<=-90,-99,v))
def at(v,la,lo): j=np.rint((54.995-la)/.01).astype(int); i=np.rint((lo+129.995)/.01).astype(int); return v[np.clip(j,0,3499),np.clip(i,0,6999)]
def lev(u): u=np.asarray(u); return np.where(u==255,np.nan,np.where(u<66,-99.,u/2.-33))
