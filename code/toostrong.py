"""Echo of 45 dBZ and more where the other map(s) have no 40 within 10 km (patches of 1 km2 and more), in km2 and as a share of all echo of 45 and more. Ours against both NOAA maps, and NOAA's maps against each other. python3 code/toostrong.py <ids> <maps> <variants>"""
import sys,os; sys.path.insert(0,"code"); import numpy as np,noaa; from scipy import ndimage as nd; from concurrent.futures import ProcessPoolExecutor
LA=54.995-np.arange(3500)/100; K2=(1.112**2*np.cos(np.radians(LA)))[:,None].astype(np.float32); S8=np.ones((3,3))
def near(g):
    """is there 40 within 10 km"""
    m=g>=40; d=nd.distance_transform_edt(~m,sampling=(1.112,1.112*.78)) if m.any() else np.full(g.shape,1e9); return d<=10
def alone(a,ok,where):
    big=(a>=45)&where; l,n=nd.label(big&~ok,S8); km=nd.sum(np.broadcast_to(K2,a.shape),l,range(1,n+1)) if n else np.zeros(0); km=np.asarray(km); return float(km[km>=1].sum()),int((km>=1).sum()),float((big*K2).sum())
def one(a):
    i,d,V=a; b,h=(noaa.read(f"raw/{i}/{k}.gz") for k in("base","hsr")); nb,nh=near(b),near(h); r={}
    for v in V:
        o=np.nan_to_num(noaa.lev(np.fromfile(f"{d}/{i}.{v}.grid",np.uint8).reshape(3500,7000)),nan=-99); own=o>-99; r[v]=alone(o,nb|nh,own); r[v+" against base only"]=alone(o,nb,own); r[v+" against lowest only"]=alone(o,nh,own)
        c=(b>=45)&(h>=45)&(noaa.lev(np.fromfile(f"{d}/{i}.{v}.grid",np.uint8).reshape(3500,7000))>-1000); big=nd.maximum_filter(np.where(own,o,-99),13)>=40; r[v+" cores"]=(int((c&big).sum()),0,int(c.sum()))
    r["NOAA lowest against base"]=alone(h,nb,own); r["NOAA base against lowest"]=alone(b,nh,own); return i,r
if __name__=="__main__":
    V=sys.argv[3].split(","); ids=[i for i in open(sys.argv[1]).read().split() if os.path.exists(f"{sys.argv[2]}/{i}.json")]
    with ProcessPoolExecutor(int(os.environ.get("N","3"))) as ex: R=list(ex.map(one,[(i,sys.argv[2],V) for i in ids]))
    for nm,w in(("all",lambda m:True),("October to April",lambda m:m not in range(5,10)),("May to September",lambda m:m in range(5,10))):
        Q=[r for i,r in R if w(int(i[2:4]))]; print(nm,len(Q),"moments")
        for k in R[0][1]:
            t=[sum(q[k][z] for q in Q) for z in range(3)]
            print("   %-28s"%k,"kept %.2f%% of %d cells"%(100*t[0]/max(1,t[2]),t[2]) if "cores" in k else "%6.0f km2 in %4d patches = %.2f%% of %.0f km2 of 45+; moments with any: %d"%(t[0],t[1],100*t[0]/max(1,t[2]),t[2],sum(q[k][0]>0 for q in Q)))
