import json,os,sys,numpy as np; sys.path.insert(0,"../../../t"); from mrms import read; from collections import Counter
B=os.path.abspath("../.."); Q=json.load(open(B+"/stick/radars.json")); i0,t,k=sys.argv[1],float(sys.argv[2]),sys.argv[3]; N={}
for q in("hsr","base"): v,o=read(f"{B}/stick-proof/maps/noaa/{i0}.{q}.grib2.gz"); N[q]=v
z=np.load(f"{B}/proof/maps/{k}/{i0}.npz"); V=z["v"]; J,I=np.nonzero((V>=(t+32)*2+2)&(V<255)); la=float(z["lat0"])-J*.005; lo=float(z["lon0"])+I*.005; j=np.rint((o["lat1"]-la)/o["dj"]).astype(int); i=np.rint((lo-o["lon1"])/o["di"]).astype(int); m=np.full(len(j),-999.)
for a in range(-3,4):
    for b in range(-3,4):
        for q in N: m=np.maximum(m,N[q][np.clip(j+a,0,N[q].shape[0]-1),np.clip(i+b,0,N[q].shape[1]-1)])
x=(m<20)&(la<49); c=Counter(zip(np.round(la[x]*4)/4,np.round(lo[x]*4)/4)); print(i0,k,"cells",len(j),"lone",x.sum())
for (a,b),n in c.most_common(6):
    d=min((np.hypot((a-q[2])*111.2,(b-q[3])*111.2*np.cos(np.radians(a))),q[0]) for q in Q); w=x&(np.round(la*4)/4==a)&(np.round(lo*4)/4==b); print("  ",a,b,n,"our dBZ middle %.0f"%np.median(-32+(V[J[w],I[w]].astype(float)-2)/2),"NOAA's most near",m[w].max(),"radar %.0f km %s"%d)
