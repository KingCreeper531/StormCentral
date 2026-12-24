"""The hailstorm at Roswell, New Mexico, May 11, 2024: ours before, ours now, NOAA's base map."""
import sys,json; sys.path.insert(0,"code"); import numpy as np,noaa,matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
i,la,lo="s240511-2332",33.1,-104.5; j=int((54.995-la)*100); k=int((lo+129.995)*100); s=(slice(j-50,j+51),slice(k-60,k+61)); g=lambda d:noaa.lev(np.fromfile(f"maps/{d}/{i}.v2.grid",np.uint8).reshape(3500,7000))[s]; b=noaa.read(f"raw/{i}/base.gz")[s]; f=lambda o:np.where(np.isnan(o),b,o)
P=[p for w in json.load(open(f"data/sbw/{i}.json"))["features"] if w["properties"]["phenomena"] in("TO","SV") for p in w["geometry"]["coordinates"]]
fig,ax=plt.subplots(1,3,figsize=(15,5)); 
for a,(n,v) in zip(ax,(("Ours, before",f(g("E"))),("Ours, now",f(g("E4"))),("NOAA's base map",b))):
    m=a.imshow(np.where(v<5,np.nan,v),cmap="turbo",vmin=0,vmax=75,extent=(lo-.6,lo+.6,la-.5,la+.5),aspect=1.19); a.set_title(n); [a.plot(*np.array(p[0])[:,:2].T,"k",lw=1.5) for p in P]; a.set_xlim(lo-.6,lo+.6); a.set_ylim(la-.5,la+.5); a.set_facecolor("white")
fig.colorbar(m,ax=ax,label="dBZ",shrink=.8); fig.suptitle("Roswell, New Mexico, May 11, 2024, 23:32 UTC. Black: severe thunderstorm warning"); plt.savefig("../pic/pictures/roswell.png",dpi=80,bbox_inches="tight")
