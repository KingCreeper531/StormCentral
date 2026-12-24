"""python3 pic.py out.png south north west east file:title ...   (.grid ours, .gz NOAA's)"""
import sys; sys.path.insert(0,"code"); import numpy as np,noaa; import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt; from matplotlib.colors import ListedColormap,BoundaryNorm
C=["#9fe8e8","#04e9e7","#019ff4","#0300f4","#02fd02","#01c501","#008e00","#fdf802","#e5bc00","#fd9500","#fd0000","#d40000","#bc0000","#f800fd","#9854c6"]; B=[0,5,10,15,20,25,30,35,40,45,50,55,60,65,70,80]
def load(p):
    if p.endswith(".gz"): return noaa.read(p)
    return noaa.lev(np.fromfile(p,np.uint8).reshape(3500,7000))
def dots(a,i,s,n,w,e):
    import json,gzip; T=json.load(gzip.open(f"truth/{i}.json.gz")); q=[(x["lat"],x["lon"],x["line"][T["back"]+10]) for x in T["stations"] if s<x["lat"]<n and w<x["lon"]<e and x["line"][T["back"]+10]!="?"]
    for wet,c in((False,"none"),(True,"white")): a.scatter([x[1] for x in q if (x[2]!=".")==wet],[x[0] for x in q if (x[2]!=".")==wet],s=13,facecolors=c,edgecolors="white" if not wet else "black",linewidths=.6,zorder=5)
DOT=__import__("os").environ.get("DOT")
if __name__=="__main__":
    o=sys.argv[1]; s,n,w,e=map(float,sys.argv[2:6]); F=[a.rsplit(":",1) for a in sys.argv[6:]]; k=len(F); c=min(k,3); r=-(-k//c); asp=(n-s)/((e-w)*np.cos(np.radians((s+n)/2))); fig,ax=plt.subplots(r,c,figsize=(5.2*c,5.2*asp*r+.4*r),squeeze=False)
    for a,(p,t) in zip(ax.ravel(),F):
        v=load(p)[int((54.995-n)*100):int((54.995-s)*100),int((w+129.995)*100):int((e+129.995)*100)]; a.set_facecolor("#1c2330"); a.imshow(np.where(np.isnan(v)|(v<5),np.nan,v),cmap=ListedColormap(C),norm=BoundaryNorm(B,15),extent=(w,e,s,n),aspect=1/np.cos(np.radians((s+n)/2)),interpolation="nearest"); a.set_title(t,fontsize=9); DOT and dots(a,DOT,s,n,w,e); a.tick_params(labelsize=6)
    for a in ax.ravel()[k:]: a.axis("off")
    plt.tight_layout(); plt.savefig(o,dpi=int(__import__("os").environ.get("DPI","100"))); print(o)
