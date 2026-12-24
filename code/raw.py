"""Every radar file a server would have had at one moment, the forecast's, and NOAA's two maps. python3 raw.py <set.json> [id ...] -> raw/<id>/ (list.json says which is which).
A scan counts from the second its classes were there too, plus 8 s of work: that's when the server hands it out."""
import sys,json,os,re; sys.path.insert(0,"code"); from net import *; from concurrent.futures import ThreadPoolExecutor
R=json.load(open("data/radars.json")); m=dt.timedelta; HID=json.load(open("data/hid.json")) if os.path.exists("data/hid.json") else None
MP={"base":("MergedBaseReflectivityQC_00.50",66),"hsr":("SeamlessHSR_00.00",70)}
def there(x): k=ktime(x[0]); lag=(x[1]-k).total_seconds(); return k+m(seconds=lag if 0<=lag<600 else 90)
def lst(c,p,T,back=25):
    r=[]
    for t in ((T-m(hours=1),T) if T.minute<back else (T,)): r+=ls(L3,f"{c}_{p}_{t:%Y_%m_%d_%H}")
    return r
def save(d,k):
    f=d+"/"+k
    if not os.path.exists(f):
        b=get(L3+"/"+k)
        if b is None: return False
        keep(f,b)
    return True
def radar(a):
    s,T,d,back=a; c=s[1:]; N=[x for x in lst(c,"N0B",T) if there(x)<=T and ktime(x[0])>T-m(minutes=25)]; H={x[0][-19:]:x for x in lst(c,"N0H",T) if there(x)+m(seconds=8)<=T}; N=sorted((x for x in N if x[0][-19:] in H),key=lambda x:ktime(x[0]))
    if not N or ktime(N[-1][0])<T-m(minutes=12): return s,None
    b=N[-1]; tb=ktime(b[0]); o={"N0B":b[0],"N0H":H[b[0][-19:]][0],"age":(T-tb).total_seconds()}
    # an earlier scan, for how the storms move
    e=[x for x in N[:-1] if m(minutes=4)<=tb-ktime(x[0])<=m(minutes=12)]
    if e: o["N0B-"]=e[-1][0]; o["N0H-"]=H[e[-1][0][-19:]][0]
    for p in("N0C","EET","N1B","N1H")+(("NAB","NBB","N2B","N3B") if HID is None or c in HID else ()):
        q=[x for x in lst(c,p,T) if there(x)<=T and ktime(x[0])>T-m(minutes=20)]
        if q: x=max(q,key=lambda x:ktime(x[0])); o[p]=x[0]; o[p+" put"]=(T-there(x)).total_seconds()
    for p in list(o):
        if isinstance(o[p],str) and not save(d,o[p]): del o[p]
    return s,o if "N0B" in o else None
W={"PRATE:surface":"rain","REFC:entire atmosphere":"column","REFD:1000 m above ground":"low"}
def hrrr(T,d):
    V=T+m(minutes=10); V=dt.datetime.fromtimestamp(round(V.replace(tzinfo=dt.timezone.utc).timestamp()/1800)*1800,dt.timezone.utc).replace(tzinfo=None); a=V.replace(minute=0,second=0,microsecond=0)
    for back in range(4):
        run=(T-m(minutes=75)).replace(minute=0,second=0,microsecond=0)-m(hours=back); fh=int((a-run).total_seconds()//3600); ok=True
        for q in(0,1):
            u=HR+f"/hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsfcf{fh+q:02d}.grib2"; I=get(u+".idx")
            if I is None: ok=False; break
            I=[x.split(":") for x in I.decode().split("\n") if x]
            for f,k in W.items():
                i=next(i for i,x in enumerate(I) if x[3]+":"+x[4]==f and not re.search(r"\d-\d",x[5])); p=f"{d}/hrrr_{k}{q}"
                if not os.path.exists(p) or os.path.getsize(p)<10000: keep(p,get(u,{"Range":f"bytes={I[i][1]}-{int(I[i+1][1])-1}"}),10000)
        if ok: return dict(w=(V-a).total_seconds()/3600,run=str(run))
def noaa(T,d,after=0):
    o={}
    for k,(p,norm) in MP.items():
        q=[]
        for t in(T-m(hours=1),T): q+=ls(MR,f"CONUS/{p}/{t:%Y%m%d}/MRMS_{p}_{t:%Y%m%d-%H}")
        b=[]
        for x in q:
            f=dt.datetime.strptime(re.search(r"_(\d{8}-\d{6})\.",x[0]).group(1),"%Y%m%d-%H%M%S"); lag=(x[1]-f).total_seconds()
            if f+m(seconds=lag if 0<=lag<300 else norm)<=T: b.append((f,x[0]))
        if b:
            f,key=max(b); o[k]=(T-f).total_seconds()
            if not os.path.exists(f"{d}/{k}.gz") or os.path.getsize(f"{d}/{k}.gz")<10000: keep(f"{d}/{k}.gz",get(MR+"/"+key),10000)
    return o
def moment(f):
    T=dt.datetime.strptime(f["time"],"%Y-%m-%dT%H:%M:%SZ"); d="raw/"+f["id"]; t0=time.time()
    if os.path.exists(d+"/list.json"): return
    os.makedirs(d,exist_ok=True)
    with ThreadPoolExecutor(24) as ex: h=ex.submit(hrrr,T,d); n=ex.submit(noaa,T,d); L=dict(ex.map(radar,[(r[0],T,d,0) for r in R])); h=h.result(); n=n.result()
    json.dump(dict(id=f["id"],time=f["time"],radars={k:v for k,v in L.items() if v},hrrr=h,noaa=n),open(d+"/list.json","w")); print(f["id"],sum(v is not None for v in L.values()),"radars",h,n,"%.0f s"%(time.time()-t0),flush=True)
if __name__=="__main__":
    for f in json.load(open(sys.argv[1]))["frames"]:
        if len(sys.argv)>2 and f["id"] not in sys.argv[2:]: continue
        for k in range(3):
            try: moment(f); break
            except Exception as e: print(f["id"],"again",repr(e)[:200],flush=True); time.sleep(5)
