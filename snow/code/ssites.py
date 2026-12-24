"""places: CLI stations with snow, and cooperative observers with snow (GHCN); index of the nearest grid cell in HRRR, NBM, GFS"""
import sys;sys.path.insert(0,'code')
import json,glob,gzip,collections,numpy as np,grids
S={}
n=collections.Counter()
for f in glob.glob('data/snow/cli/*.json'):
    for s,la,lo,sn,*_ in json.load(open(f)):
        if sn not in(None,'M'):n[s]+=1;S[s]=(la,lo,None)
S={s:v for s,v in S.items() if 24<v[0]<49.5 and -125.5<v[1]<-66}
C=set(S);g=collections.Counter()
for y in(2025,2026):
    for l in gzip.open(f'data/snow/ghcn/{y}.snow.gz','rt'):
        p=l.split(',');mo=int(p[1][4:6])
        if (mo<=4 or mo>=11) and not p[5]:g[p[0]]+=1
for l in open('data/snow/ghcn/st.txt'):
    i=l[:11]
    if g.get(i,0)>=120 and i.startswith('US'):
        la,lo,el=float(l[12:20]),float(l[21:30]),float(l[31:37])
        if 24<la<49.5 and -125.5<lo<-66:S[i]=(la,lo,None if el<-900 else el)
ids=sorted(S);print(len(C),'CLI',len(ids)-len(C),'coop')
grids.la=np.array([S[i][0] for i in ids]);grids.lo=np.array([S[i][1] for i in ids]);o={}
b=grids.idxget('https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.20260101/conus/hrrr.t12z.wrfsfcf01.grib2',':HGT:surface:');A,O,V,nn=grids.latlon(b);h=V.copy()
def near(A,O,nn):
    grids.el=np.zeros(len(ids));return grids.pick(A,O,np.zeros(A.size),nn)[0]
o['h']=near(A,O,nn);hh=V[o['h']];o['elev']=np.array([S[i][2] if S[i][2] is not None else hh[k] for k,i in enumerate(ids)],float);o['hh']=hh
b=grids.idxget('https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.20260615/13/core/blend.t13z.core.f071.co.grib2',':TMP:2 m above ground:71 hour fcst:');A,O,V,nn=grids.latlon(b);o['n']=near(A,O,nn)
b=grids.idxget('https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.20260101/12/atmos/gfs.t12z.pgrb2.0p25.f024',':HGT:surface:');A,O,V,nn=grids.latlon(b);o['g']=near(A,O,nn)
np.savez('data/snow/sites.npz',ids=ids,cli=np.array([i in C for i in ids]),lat=grids.la,lon=grids.lo,**o)
