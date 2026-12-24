"""Is there something of the airport radar in NOAA's base map? Its values explained by the normal radar's scan and by the airport radar's; the lowest-beam map, which surely doesn't use them, is the control."""
import json; from fl import *
a=np.arange(-39.5,40,1.); X,Y=np.meshgrid(a,a); R=np.hypot(X,Y); out={"base":[],"hsr":[]}
for e in events():
    la,lo=e.m["lat"],e.m["lon"]; A_=la+Y/111.2; O_=lo+X/111.2/np.cos(np.radians(A_))
    for i in e.m["pick"]:
        if "noaa" not in e.tz[i]: continue
        for p,k in e.tz[i]["noaa"].items():
            n=e.noaa[k]; j=np.round((n["lat0"]-A_)/n["d"]).astype(int); q=np.round((O_-n["lon0"])/n["d"]).astype(int); h,w=n["v"].shape; N=np.nan_to_num(np.maximum(db(n["v"][np.clip(j,0,h-1),np.clip(q,0,w-1)]),0)); m=(R>6)&(R<38)&(N>=10)
            if m.sum()<400: continue
            P=[]
            for s in e.scans:
                if -900<s["t"]-n["t"]<30: kk,az=polar(s,A_,O_); P.append((np.nan_to_num(np.maximum(db(gates(s,kk,az)),0)),height(s,kk).mean()))
            T=[np.nan_to_num(np.maximum(db(at_xy(z,X,Y)),0)) for z in e.tz if -420<z["t"]-n["t"]<30]
            if len(P)<2 or not T: continue
            c=lambda z:np.corrcoef(z[m],N[m])[0,1]; b=sorted(P,key=lambda z:-c(z[0])); t=max(T,key=c); M=np.stack([b[0][0][m],b[1][0][m],t[m],np.ones(m.sum())],1); w,*_=np.linalg.lstsq(M,N[m],rcond=None); out[p].append((e.id,w[0]+w[1],w[2],c(b[0][0]),c(t),b[0][1]))
for p,v in out.items(): x=np.array([[y for y in r[1:]] for r in v]); print(p,len(v),"maps,",len({r[0] for r in v}),"hours: weight of the normal radars %.2f, of the airport radar %.3f (10/90%%: %.2f to %.2f); likeness to normal %.3f, to airport %.3f; airport more alike in %d"%(np.median(x[:,0]),np.median(x[:,1]),*np.percentile(x[:,1],[10,90]),x[:,2].mean(),x[:,3].mean(),(x[:,3]>x[:,2]).sum()))
