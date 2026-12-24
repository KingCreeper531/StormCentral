"""Turns the saved rows into one line per point: the best beam (lowest one the ground leaves at least half of), the second and third best, all radars together, satellite."""
from lab import *
KA=4/3*6371.; TI=("","NAB","N1B","NBB","N2B","N3B"); EL=(.5,.9,1.3,1.8,2.4,3.1); D=np.pi/180
def tilts(fr,most=50):
    """per row: the lowest tilt that isn't hidden -> tilt number, its value, its height above the sea, its height above the ground"""
    c=fr.c; km=c("km"); el0=c("el"); hr=c("hmsl")-(KA*np.cos(el0*D)/np.cos(el0*D+km/KA)-KA); g=c("hmsl")-c("hagl"); j=np.full(len(km),-1); v=np.full(len(km),np.nan,np.float32); m=v.copy(); h=np.full(len(km),np.inf)
    for t in range(6):
        e=el0 if t==0 else c("el"+TI[t]); hh=hr+KA*np.cos(e*D)/np.cos(e*D+km/KA)-KA; x=c("v"+TI[t]) if t else c("v"); y=c("m1"+TI[t]) if t else c("m1"); ok=(j<0)&(c(f"blk{t}")<=most)&np.isfinite(e)&np.isfinite(x)&(km<(455,415,372,328,284,250)[t]); j[ok]=t; v[ok]=x[ok]; m[ok]=y[ok]; h[ok]=hh[ok]
    return j,v,m,h,h-g
def ranks(fr,key,n=3):
    """rows of the n best radars per point"""
    o=np.lexsort((key,fr.pt)); p=fr.pt[o]; s=np.r_[True,p[1:]!=p[:-1]]; st=np.flatnonzero(s); rk=np.arange(len(p))-np.repeat(st,np.diff(np.r_[st,len(p)])); out=[]
    for i in range(n): r=np.full(fr.n,-1); q=(rk==i)&np.isfinite(key[o]); r[p[q]]=o[q]; out.append(r)
    return out
ONE=["km","az","blk0","blk1","blk2","age","el","v","med1","max1","tg","tr","unk1","unk4"]+[a+b for a in("e","m") for b in("1","4","12","30")]+[f"f{a}_{b}" for a in(0,5,15,25) for b in(1,4,12,30)]+[a+b for a in("bio","clu","ice","rain","big","hail") for b in("1","4","12")]+["cc1","cch1","ccl1","cc4","cch4","ccl4","topx4","topm4","topx12","topm12"]+[a+t for t in TI[1:] for a in("v","m1","m4","f5","e4","f5w")]+[a+t for t in("NAH","N1H") for a in("bio","clu","ice","rain","big")]
TWO=["km","v","m1","m4","f5_4","f5_12","bio4","clu4","ice4","rain4","big4","topx4","m1N1B","cc4"]
def points(fr):
    j,v,m,h,ag=tilts(fr); r=ranks(fr,h); X={}; g=lambda a,q:np.where(q>=0,a[np.maximum(q,0)],np.nan).astype(np.float32)
    X["tilt"]=g(j.astype(float),r[0]); X["val"]=g(v,r[0]); X["vm1"]=g(m,r[0]); X["agl"]=g(ag,r[0])
    for k in ONE: X[k]=g(fr.c(k),r[0])
    for i in(1,2):
        X[f"val{i+1}"]=g(v,r[i]); X[f"agl{i+1}"]=g(ag,r[i])
        for k in TWO: X[f"{k}~{i+1}"]=g(fr.c(k),r[i])
    lo=ag<5
    for nm,a in(("allm1",np.where(lo,m,np.nan)),("alltop",fr.c("topx4")),("allf5",np.where(lo,fr.c("f5_4"),np.nan)),("allbio",np.where(lo,fr.c("bio4"),np.nan)),("allwx",np.where(lo,fr.c("ice4")+fr.c("rain4"),np.nan))):
        b=np.full(fr.n,-99.); np.maximum.at(b,fr.pt,np.nan_to_num(a,nan=-99)); X[nm+"max"]=b.astype(np.float32); w=np.isfinite(a); X[nm+"avg"]=(np.bincount(fr.pt[w],a[w],fr.n)/np.maximum(np.bincount(fr.pt[w],minlength=fr.n),1)).astype(np.float32)
    if fr.sat:
        for k,a in fr.sat.items(): X["s_"+k]=a
    X["row"]=r[0]; X["row2"]=r[1]; X["row3"]=r[2]; return X
def table(FR,cols):
    return np.concatenate([np.stack([x.X[k] if k in x.X else np.full(x.n,np.nan,np.float32) for k in cols],1) for x in FR])
