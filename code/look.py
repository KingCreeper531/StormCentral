import sys; sys.path.insert(0,"code"); import numpy as np,noaa,l3read as X,glob,json,matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
i,la,lo,half,rad,out,d=sys.argv[1],*map(float,sys.argv[2:5]),*sys.argv[5:8]; j=int((54.995-la)*100);k=int((lo+129.995)*100);n=int(half*100); s=(slice(j-n,j+n+1),slice(k-int(1.25*n),k+int(1.25*n)+1)); e=(lo-1.25*half,lo+1.25*half,la-half,la+half)
o=noaa.lev(np.fromfile(f"maps/{d}/{i}.v2.grid",np.uint8).reshape(3500,7000))[s]; b,h=(noaa.read(f"raw/{i}/{q}.gz")[s] for q in("base","hsr")); R={r[0][1:]:r for r in json.load(open("data/radars.json"))}[rad]; Y,XX=np.meshgrid(np.linspace(la+half,la-half,300),np.linspace(lo-1.25*half,lo+1.25*half,300),indexing="ij"); dy=(Y-R[2])*111.2; dx=(XX-R[3])*111.2*np.cos(np.radians(la)); km=np.hypot(dx,dy); az=np.degrees(np.arctan2(dx,dy))%360
P=[("ours",o),("NOAA base",b),("NOAA lowest",h)]; f=json.load(open(f"raw/{i}/list.json"))["radars"]["K"+rad]; print(json.dumps({q:v for q,v in f.items()}))
for p in("N0B","N1B","N2B"):
    if p in f:
        q=X.read(open(f"raw/{i}/{f[p]}","rb").read()); t=np.where(q["tab"]<-90,-99,q["tab"]); r=q["lut"][(az*10).astype(int)%3600]; g=np.clip((km/q["gate"]).astype(int)-q["first"],0,q["D"].shape[1]-1); P.append((f"{rad} {p} {q['el']}",np.where(r>=0,t[q["D"][r,g]],-99)))
fig,ax=plt.subplots(2,3,figsize=(16,10),layout="constrained")
for a,(nm,g) in zip(ax.flat,P): m=a.imshow(np.where(g<5,np.nan,g),cmap="turbo",vmin=0,vmax=70,extent=e,aspect=1.28); a.set_title(nm); a.plot(R[3],R[2],"k^")
fig.colorbar(m,ax=ax); plt.savefig(out,dpi=60)
