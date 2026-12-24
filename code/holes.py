"""What people see (ours, and NOAA's base map where ours can't tell) inside warnings, and strong storms that ours draws as next to nothing. python3 code/holes.py <maps folder>"""
import sys,json,os; sys.path.insert(0,"code"); import numpy as np,noaa; from scipy import ndimage as nd; from matplotlib.path import Path; d=sys.argv[1]
LA=54.995-np.arange(3500)/100; LO=-129.995+np.arange(7000)/100; res=[]; holes=[]; core=0; n=0
for i in sorted(x.split(".")[0] for x in os.listdir(d) if x.endswith(".v2.grid")):
    o=noaa.lev(np.fromfile(f"{d}/{i}.v2.grid",np.uint8).reshape(3500,7000)); b=noaa.read(f"raw/{i}/base.gz"); h=noaa.read(f"raw/{i}/hsr.gz"); own=~np.isnan(o); see=np.where(own,o,b); n+=1
    p=f"data/sbw/{i}.json"
    if os.path.exists(p):
        for w in json.load(open(p))["features"]:
            q=w["properties"]
            if q["phenomena"] not in("TO","SV") or q["significance"]!="W": continue
            for poly in w["geometry"]["coordinates"]:
                c=np.array(poly[0])[:,:2]; j0,j1=int((54.995-c[:,1].max())*100)-8,int((54.995-c[:,1].min())*100)+9; i0,i1=int((c[:,0].min()+129.995)*100)-8,int((c[:,0].max()+129.995)*100)+9
                if j0<0 or i0<0 or j1>3500 or i1>7000: continue
                X,Y=np.meshgrid(LO[i0:i1],LA[j0:j1]); m=Path(c).contains_points(np.c_[X.ravel(),Y.ravel()]).reshape(X.shape); 
                if not m.any(): m[tuple(np.array(m.shape)//2)]=True
                m6=nd.binary_dilation(m,noaa.disk(6,c[:,1].mean())); s=(slice(j0,j1),slice(i0,i1)); k=lambda a,z:float(a[s][z].max()); res.append((i,q["phenomena"],q["wfo"],q["eventid"],round(k(see,m)-k(b,m),3),round(k(see,m6)-k(b,m),3),k(b,m)))
    # a storm of 50 dBZ and more in both of NOAA's maps, where ours decides and has under 30 within 8 km
    s=(b>=50)&(h>=50)&own; core+=int(s.sum()); big=nd.maximum_filter(np.where(own,o,b),17); l,k=nd.label(s&(big<30),np.ones((3,3)))
    for q in range(1,k+1): y,x=np.nonzero(l==q); holes.append((i,round(LA[int(y.mean())],2),round(LO[int(x.mean())],2),len(y),float(b[l==q].max()),float(big[l==q].max())))
v=np.array([r[4] for r in res]); print(n,"moments;",len(res),"warnings as people see them: more than 3 dB weaker in",int((v<-3).sum()),"; with 6 km around in",sum(r[4]<-3 and r[5]<-3 for r in res)); [print("  ",r) for r in sorted(res,key=lambda r:r[4])[:6]]
print("NOAA cores of 50+ where ours decides:",core,"cells; drawn as under 30 within 8 km:",sum(h[3] for h in holes),"cells in",len(holes),"patches"); [print("  ",h) for h in sorted(holes,key=lambda h:-h[3])[:25]]
