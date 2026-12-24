import json,os,sys,numpy as np; sys.path.insert(0,"../../../t"); from mrms import read
km_=lambda A,B_,x:np.hypot((A-x[2])*111.2,(B_-x[3])*111.2*np.cos(np.radians(A)))
B=os.path.abspath("../.."); Q=json.load(open(B+"/stick/radars.json")); i0=sys.argv[1]; t=float(sys.argv[2])
N={}
for k in("hsr","base"): v,o=read(f"{B}/stick-proof/maps/noaa/{i0}.{k}.grib2.gz"); N[k]=v
ny,nx=N["hsr"].shape; z=np.load(f"{B}/proof/maps/B+est/{i0}.npz"); V=z["v"]; s=(N["hsr"]>=t)&(N["base"]>=t); J,I=np.nonzero(s); la=o["lat1"]-J*o["dj"]; lo=o["lon1"]+I*o["di"]; j=np.rint((float(z["lat0"])-la)/.005).astype(int); i=np.rint((lo-float(z["lon0"]))/.005).astype(int); r=6; mx=np.zeros(len(j)); b=np.zeros(len(j),bool)
for k in range(len(j)):
    w=V[max(0,j[k]-r):j[k]+r+1,max(0,i[k]-r):i[k]+r+1]; b[k]=(w==255).all() if w.size else True; x=np.where((w==255)|(w<2),0,w); mx[k]=-32+(x.max()-2)/2 if w.size and x.max()>0 else -99
hid=(mx<20)&~b; nb=np.min([km_(la,lo,x) for x in Q],0); hid&=(nb<230)&(la<49); print("cells",len(j),"hidden",hid.sum(),"grid",o["di"]); from collections import Counter
km=lambda A,B_,C,D:np.hypot((A-C)*111.2,(B_-D)*111.2*np.cos(np.radians(A)))
c=Counter((round(a*2)/2,round(q*2)/2) for a,q in zip(la[hid],lo[hid]))
for (a,q),n in c.most_common(8):
    m=hid&(np.round(la*2)/2==a)&(np.round(lo*2)/2==q); d=min((km(a,q,x[2],x[3]),x[0]) for x in Q); print(a,q,n,"NOAA hsr",np.median(N["hsr"][J[m],I[m]]),"base",np.median(N["base"][J[m],I[m]]),"ours most",Counter(np.round(mx[m]/10)*10).most_common(3),"nearest radar km",[round(float(d[0])),d[1]])
