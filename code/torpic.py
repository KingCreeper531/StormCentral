import sys,json; sys.path.insert(0,"code"); import numpy as np; from pic import C,B; import matplotlib.pyplot as plt; from matplotlib.colors import ListedColormap,BoundaryNorm
o,base,title=sys.argv[1:4]; K=[a.split(":",1) for a in sys.argv[4:]]; j=json.load(open(base+".json")); e=j["h"]/np.cos(np.radians(j["la0"])); fig,ax=plt.subplots(1,len(K),figsize=(4.6*len(K),4.9))
for a,(k,t) in zip(np.atleast_1d(ax),K):
    v=np.fromfile(f"{base}.{k}.f32","<f4").reshape(j["n"],j["w"]); a.set_facecolor("#1c2330"); a.imshow(np.where(np.isnan(v)|(v<5),np.nan,v),cmap=ListedColormap(C),norm=BoundaryNorm(B,15),extent=(j["lo0"]-e,j["lo0"]+e,j["la0"]-j["h"],j["la0"]+j["h"]),aspect=1/np.cos(np.radians(j["la0"])),interpolation="nearest"); a.set_title(t,fontsize=10); a.tick_params(labelsize=7)
fig.suptitle(title,fontsize=11); plt.tight_layout(); plt.savefig(o,dpi=int(__import__("os").environ.get("DPI","90"))); print(o)
