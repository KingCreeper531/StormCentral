"""Lightning seen by the satellites (GOES East and West) around the points of a frame in the 12 minutes before it. python3 glm.py [frame ...] -> ../data/glm/<frame>.npz. Only files that were there at that second."""
import os,sys,json,io,glob,time,re,datetime as dt,numpy as np,h5py
from concurrent.futures import ThreadPoolExecutor
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../../t"); from s3 import ls,get
def B(n): return f"https://noaa-goes{n}.s3.amazonaws.com"
def scan(k): return dt.datetime.strptime(re.search(r"_s(\d{13})",k).group(1),"%Y%j%H%M%S")
def files(n,T):
    r=[]
    for t in ((T-dt.timedelta(hours=1),T) if T.minute<13 else (T,)): r+=ls(B(n),f"GLM-L2-LCFA/{t:%Y/%j/%H}/")
    return [x for x in r if T-dt.timedelta(minutes=12)<=scan(x[0])<=T-dt.timedelta(seconds=45)]
def one(a):
    n,k,T=a
    try:
        f=h5py.File(io.BytesIO(get(B(n)+"/"+k,60)),"r"); la,lo=f["flash_lat"][...],f["flash_lon"][...]; q=f["flash_quality_flag"][...]==0
        for d in("flash_lat","flash_lon"):
            v=f[d]
            if "scale_factor" in v.attrs: raise ValueError("packed")
        return la[q],lo[q],np.full(q.sum(),(T-scan(k)).total_seconds()/60)
    except Exception as e: return np.zeros(0),np.zeros(0),np.zeros(0)
if __name__=="__main__":
    os.makedirs(H+"/../data/glm",exist_ok=True); F={f["id"]:f for f in json.load(open(H+"/../../stick-reach/frames.json"))["frames"]}
    for p in sorted(glob.glob(H+"/../data/x/*.npz")):
        i=os.path.basename(p)[:-4]; out=H+f"/../data/glm/{i}.npz"
        if (len(sys.argv)>1 and i not in sys.argv[1:]) or os.path.exists(out) or i not in F: continue
        t0=time.time(); z=np.load(p); la,lo=z["la"],z["lo"]; T=dt.datetime.strptime(F[i]["time"],"%Y-%m-%dT%H:%M:%SZ"); d={}; nb=0
        for nm,n in(("e",16 if T<dt.datetime(2025,4,7,15) else 19),("w",18)):
            L=files(n,T); nb+=sum(x[2] for x in L)
            with ThreadPoolExecutor(10) as ex: R=list(ex.map(one,[(n,x[0],T) for x in L]))
            fa,fo,fm=[np.concatenate([r[j] for r in R]) if R else np.zeros(0) for j in range(3)]; m=(fa>22)&(fa<52)&(fo>-130)&(fo<-60); fa,fo,fm=fa[m],fo[m],fm[m]
            c8,c25,last=[np.zeros(len(la),np.float32) for _ in range(2)]+[np.full(len(la),60,np.float32)]
            for a in range(0,len(la),2000):
                s=slice(a,a+2000); y=(fa[None]-la[s,None])*111.2; x=(fo[None]-lo[s,None])*111.2*np.cos(np.radians(la[s,None])); k=np.hypot(x,y); c8[s]=(k<=10).sum(1); c25[s]=(k<=30).sum(1)
                if len(fa): last[s]=np.where(k<=15,fm[None],60).min(1)
            d["n8"+nm]=c8; d["n25"+nm]=c25; d["last"+nm]=last
        np.savez_compressed(out,**{k[:-1]:(np.maximum(d[k[:-1]+"e"],d[k[:-1]+"w"]) if k[0]=="n" else np.minimum(d[k[:-1]+"e"],d[k[:-1]+"w"])) for k in("n8e","n25e","laste")}); print(i,"files MB %.1f"%(nb/1e6),"flashes near points",int((d["n25e"]>0).sum()),"s %.0f"%(time.time()-t0),flush=True)
