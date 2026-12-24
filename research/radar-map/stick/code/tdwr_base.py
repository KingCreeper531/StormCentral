"""Second proof, for the map the app shows (MergedBaseReflectivityQC): does it look like the airport radar's scan or like the normal radar's? python3 tdwr_base.py [frames]"""
import sys,json,numpy as np; from age import *
Q=json.load(open(R+"/radars.json")); sa=np.array([[q[2],q[3]] for q in Q]); W=[]
for f in [f for f in frames("practice") if (not sys.argv[1:] or f["id"] in sys.argv[1:])]:
    g,h=load("noaa:base",f),load("noaa:hsr",f)
    if g is None: continue
    T=when(f)
    for t in "CLT PBI CMH CVG MCI JFK IAH BWI EWR DAY MCO DTW DFW FLL PHL SLC MEM LAS".split():
        z=ls(L3,f"{t}_TZL_{T:%Y_%m_%d_%H}")
        if not z: continue
        try: d0=X.read(get(L3+"/"+z[0][0]))
        except Exception as e: print(t,e); continue
        a,o,d=box(d0["lat"],d0["lon"],40,1); k=(d>4)&(d<40); a,o,d=a[k],o[k],d[k]; M=dbz(g.at(a,o))
        if (M>=15).mean()<.15: continue
        n=Q[int(km(d0["lat"],d0["lon"],sa[:,0],sa[:,1]).argmin())]; r=[]
        for s,p in((t,"TZL"),(n[0][1:],"N0B")):
            sc=scans(s,p,T,16); l=[(like(M,X.sample(x,a,o)),like(dbz(h.at(a,o)),X.sample(x,a,o))) for _,x in sc]; l=[x for x in l if not np.isnan(x[0])]; r.append((max(x[0] for x in l),max(x[1] for x in l)) if l else (np.nan,np.nan))
        if np.isnan(r).any(): continue
        W.append((r[0][0],r[1][0],r[0][1],r[1][1])); print(f["id"],t,"base map like the airport radar %.2f, like %s %.2f | one-radar map: %.2f, %.2f"%(r[0][0],n[0],r[1][0],r[0][1],r[1][1]),flush=True)
W=np.array(W); print(len(W),"cases; closer to the normal radar: base map",int((W[:,1]>W[:,0]).sum()),", one-radar map",int((W[:,3]>W[:,2]).sum()),"| middle likeness: base with airport %.2f, with normal %.2f; one-radar with airport %.2f, with normal %.2f"%tuple(np.median(W,axis=0)))
