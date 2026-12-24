"""NOAA's maps for every frame: the newest file a viewer could have had at the frame's time.
python3 noaa.py [frame ...]"""
import sys,os,json,re,datetime as dt
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../../t"); from s3 import ls,get,MR
P={"base":"MergedBaseReflectivityQC_00.50","hsr":"SeamlessHSR_00.00","comp":"MergedReflectivityQCComposite_00.50","rate":"PrecipRate_00.00"}
NORMAL={"base":66,"hsr":70,"comp":47,"rate":180}        # seconds a file is normally there after its own time (measured, middle of 90 files)
def ftime(k): return dt.datetime.strptime(re.search(r"_(\d{8}-\d{6})\.",k).group(1),"%Y%m%d-%H%M%S")
def newest(p,T):
    c=[]
    for t in (T-dt.timedelta(hours=1),T): c+=ls(MR,f"CONUS/{P[p]}/{t:%Y%m%d}/MRMS_{P[p]}_{t:%Y%m%d-%H}")
    best=None
    for k,m,s in c:
        f=ftime(k); lag=(m-f).total_seconds(); there=f+dt.timedelta(seconds=lag if 0<=lag<300 else NORMAL[p])   # a file put there much later counts as if it had come normally
        if there<=T and (best is None or f>best[1]): best=(k,f,lag,s)
    return best
if __name__=="__main__":
    F=json.load(open(H+"/../frames.json"))["frames"]; O=H+"/../maps/noaa/"; os.makedirs(O,exist_ok=True); idx=H+"/../maps/noaa/index.json"; I=json.load(open(idx)) if os.path.exists(idx) else {}
    for f in F:
        if len(sys.argv)>1 and f["id"] not in sys.argv[1:]: continue
        T=dt.datetime.strptime(f["time"],"%Y-%m-%dT%H:%M:%SZ"); I.setdefault(f["id"],{})
        for p in P:
            out=f"{O}{f['id']}.{p}.grib2.gz"
            if os.path.exists(out) and p in I[f["id"]]: continue
            b=newest(p,T)
            if not b: print(f["id"],p,"NOTHING THERE"); continue
            open(out,"wb").write(get(MR+"/"+b[0])); I[f["id"]][p]=dict(key=b[0],time=b[1].strftime("%Y-%m-%dT%H:%M:%SZ"),age_s=int((T-b[1]).total_seconds()),came_after_s=int(b[2]),bytes=b[3])
        json.dump(I,open(idx,"w"),indent=0); print(f["id"],{p:(v["age_s"],v["came_after_s"]) for p,v in I[f["id"]].items()},flush=True)
