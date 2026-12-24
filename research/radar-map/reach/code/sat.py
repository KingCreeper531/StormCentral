"""What the weather satellites (GOES East and West) saw at the points of a frame: cloud mask, cloud top temperature, NOAA's own rain estimate from the satellite.
python3 sat.py [frame ...] -> ../data/sat/<frame>.npz. Newest file there at that second."""
import os,sys,json,io,math,glob,time,datetime as dt,numpy as np,h5py,re
from concurrent.futures import ThreadPoolExecutor
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../../t"); from s3 import ls,get
def B(n): return f"https://noaa-goes{n}.s3.amazonaws.com"
def scan(k): return dt.datetime.strptime(re.search(r"_s(\d{13})",k).group(1),"%Y%j%H%M%S")
def newest(sat,prod,T,ch=""):
    r=[]
    for t in ((T-dt.timedelta(hours=1),T) if T.minute<35 else (T,)):
        for m in ("M6","M3"): 
            q=ls(B(sat),f"{prod}/{t:%Y/%j/%H}/OR_{prod}-{m}{ch}"); r+=q
            if q: break
    r=[x for x in r if (scan(x[0])+dt.timedelta(seconds=min(900,(x[1]-scan(x[0])).total_seconds())))<=T and scan(x[0])>T-dt.timedelta(minutes=40)]; return max(r,key=lambda x:scan(x[0])) if r else None
def grid(f,la,lo):
    p=f["goes_imager_projection"].attrs; h=float(np.ravel(p["perspective_point_height"])[0]); a=float(np.ravel(p["semi_major_axis"])[0]); b=float(np.ravel(p["semi_minor_axis"])[0]); l0=math.radians(float(np.ravel(p["longitude_of_projection_origin"])[0])); HH=h+a
    ph=np.radians(la); lm=np.radians(lo); pc=np.arctan((b*b)/(a*a)*np.tan(ph)); e2=1-(b*b)/(a*a); rc=b/np.sqrt(1-e2*np.cos(pc)**2); sx=HH-rc*np.cos(pc)*np.cos(lm-l0); sy=-rc*np.cos(pc)*np.sin(lm-l0); sz=rc*np.sin(pc); y=np.arctan(sz/sx); x=np.arcsin(-sy/np.sqrt(sx*sx+sy*sy+sz*sz))
    g=lambda n,v:np.round((v-f[n].attrs["add_offset"][0])/f[n].attrs["scale_factor"][0]).astype(int); return g("y",y),g("x",x)
def val(f,n): d=f[n]; a=d[...].astype(np.float32); fv=d.attrs.get("_FillValue"); bad=(d[...]==fv[0]) if fv is not None else np.zeros(a.shape,bool); a=a*float(np.ravel(d.attrs.get("scale_factor",1))[0])+float(np.ravel(d.attrs.get("add_offset",0))[0]) if "scale_factor" in d.attrs else a; a[bad]=np.nan; return a
def win(a,j,i,r,fn):
    y,x=np.meshgrid(np.arange(-r,r+1),np.arange(-r,r+1)); J=j[:,None]+y.ravel()[None]; I=i[:,None]+x.ravel()[None]; ok=(J>=0)&(J<a.shape[0])&(I>=0)&(I<a.shape[1]); v=np.where(ok,a[np.clip(J,0,a.shape[0]-1),np.clip(I,0,a.shape[1]-1)],np.nan)
    with np.errstate(all="ignore"):
        import warnings; warnings.simplefilter("ignore"); return fn(v,axis=1)
def one(sat,T,la,lo):
    o={}; info={}
    for nm,prod,ch,vs in(("bt","ABI-L2-CMIPC","C13",("CMI",)),("mask","ABI-L2-ACMC","",("BCM","Cloud_Probabilities")),("rr","ABI-L2-RRQPEF","",("RRQPE",))):
        k=newest(sat,prod,T,ch)
        if not k: continue
        try: f=h5py.File(io.BytesIO(get(B(sat)+"/"+k[0],60)),"r"); j,i=grid(f,la,lo)
        except Exception as e: print(sat,k[0],"damaged",e); continue
        info[nm]=((T-scan(k[0])).total_seconds(),k[2])
        for v in vs:
            if v not in f: continue
            a=val(f,v); s={"CMI":"bt","BCM":"cm","Cloud_Probabilities":"cp","RRQPE":"rr"}[v]
            o[s]=win(a,j,i,0,np.nanmean)
            o[s+"min"]=win(a,j,i,5,np.nanmin); o[s+"max"]=win(a,j,i,5,np.nanmax); o[s+"mean"]=win(a,j,i,5,np.nanmean); o[s+"wide"]=win(a,j,i,12,np.nanmean)
    return o,info
if __name__=="__main__":
    os.makedirs(H+"/../data/sat",exist_ok=True); F={f["id"]:f for r in("stick","stick-reach") if os.path.exists(H+f"/../../{r}/frames.json") for f in json.load(open(H+f"/../../{r}/frames.json"))["frames"]}
    for p in sorted(glob.glob(H+"/../data/x/*.npz")):
        i=os.path.basename(p)[:-4]; out=H+f"/../data/sat/{i}.npz"
        if (len(sys.argv)>1 and i not in sys.argv[1:]) or os.path.exists(out): continue
        z=np.load(p); la,lo=z["la"],z["lo"]; T=dt.datetime.strptime(F[i]["time"],"%Y-%m-%dT%H:%M:%SZ"); t0=time.time(); e,ei=one(16 if T<dt.datetime(2025,4,7,15) else 19,T,la,lo); w,wi=one(18,T,la,lo); d={}
        for k in set(e)|set(w):
            a=e.get(k,np.full(len(la),np.nan)); b=w.get(k,np.full(len(la),np.nan)); d[k]=np.where((lo<-106)&np.isfinite(b)|~np.isfinite(a),b,a).astype(np.float32)
        np.savez_compressed(out,**d); print(i,"east",ei,"west",wi,"missing",{k:round(float(np.isnan(v).mean()),3) for k,v in d.items() if k in("bt","cm","cp","rr")},"s %.0f"%(time.time()-t0),flush=True)
