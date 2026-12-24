from feat import *
FR=load(("practice","reach")); acc={}
for x in FR:
    j,v,m,h,ag=tilts(x); r=ranks(x,h); q=r[0]; km=np.where(q>=0,x.c("km")[np.maximum(q,0)],1e9)
    for lo,hi in((0,1),(1,2),(2,3),(3,6),(6,12)):
        i=np.flatnonzero((km>=lo)&(km<hi)&(np.arange(x.n)<x.ns)); 
        for w in(True,False):
            k=i[x.wet[i]==w]; a=acc.setdefault((lo,w),{}); a["n"]=a.get("n",0)+len(k)
            for nm in("v","m1","m4","vNAB","vN1B","vNBB","vN2B","vN3B","m4N3B"): a[nm]=a.get(nm,0)+np.nansum(x.c(nm)[q[k]]>=5)
            r2=r[1][k]; a["radar2 v"]=a.get("radar2 v",0)+np.nansum(v[r2]>=5); a["radar2 cleaned"]=a.get("radar2 cleaned",0)+np.nansum((v[r2]>=5)&((x.c("ice4")+x.c("rain4"))[r2]>.4)); r3=r[2][k]; a["best of 2,3 clean"]=a.get("best of 2,3 clean",0)+np.nansum(((v[r2]>=5)&((x.c("ice4")+x.c("rain4"))[r2]>.4))|((v[r3]>=5)&((x.c("ice4")+x.c("rain4"))[r3]>.4)))
            a["hsr"]=a.get("hsr",0)+np.nansum(x.noaa["hsr"][k]>=5); a["base"]=a.get("base",0)+np.nansum(x.noaa["base"][k]>=5)
for k,a in acc.items(): print(k,a["n"],{n:round(100*float(v)/max(1,a["n"])) for n,v in a.items() if n!="n"})
