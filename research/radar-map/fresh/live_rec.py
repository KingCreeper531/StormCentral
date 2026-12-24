"""Records for N minutes: when NOAA's picture server first lists each time of its map (and really draws it), and when our own live process (another job's, read only) wrote each piece.
python3 live_rec.py <minutes> <outdir>"""
import sys,os,re,json,time,urllib.request,email.utils,threading
mins=float(sys.argv[1]); out=sys.argv[2]; os.makedirs(out,exist_ok=True); end=time.time()+60*mins
LIVE="./server/live"
CAP="https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows?service=WMS&version=1.3.0&request=GetCapabilities"
MAP="https://opengeo.ncep.noaa.gov/geoserver/conus/ows?service=WMS&version=1.3.0&request=GetMap&layers=conus_bref_qcd&styles=&format=image/png8&transparent=true&crs=EPSG:3857&width=256&height=256&bbox=-9500000,3800000,-9200000,4100000&time="
def get(u):
    t=time.time()
    with urllib.request.urlopen(u,timeout=30) as r: b=r.read(); d=r.headers.get("Date"); return b,t,time.time(),email.utils.parsedate_to_datetime(d).timestamp() if d else None
def noaa():
    f=open(out+"/noaa.jsonl","a"); seen=None
    while time.time()<end:
        try:
            b,a,z,srv=get(CAP); m=re.search(rb'<Dimension name="time"[^>]*>([^<]*)<',b); L=m.group(1).decode().split(",") if m else []; new=L[-1] if L else None
            first=seen is None
            if L and (seen is None or set(L)-seen):
                for x in sorted(set(L)-(seen or set(L[:-1]))):
                    try: q,qa,qz,_=get(MAP+urllib.request.quote(x)); ok=[len(q),q[:4]==b"\x89PNG",round(qz-qa,2)]
                    except Exception as e: ok=[str(e)]
                    f.write(json.dumps(dict(k="new",time=x,seen=z,srv=srv,first=first,draw=ok))+"\n")
                seen=set(L)
            f.write(json.dumps(dict(k="ask",at=z,srv=srv,took=round(z-a,3),newest=new,n=len(L)))+"\n")
        except Exception as e: f.write(json.dumps(dict(k="fail",at=time.time(),err=str(e)))+"\n")
        f.flush(); time.sleep(10)
def ours():
    f=open(out+"/ours.jsonl","a"); seen=set()
    while time.time()<end:
        try:
            for d in os.scandir(LIVE):
                if not d.is_dir(): continue
                for x in os.scandir(d.path):
                    k=d.name+"/"+x.name
                    if x.name.endswith(".bin") and k not in seen: seen.add(k); f.write(json.dumps([k,x.stat().st_mtime,time.time()])+"\n")
            j=os.stat(LIVE+"/latest.json"); f.write(json.dumps(["list",j.st_mtime,time.time()])+"\n")
        except Exception as e: f.write(json.dumps(["fail",str(e),time.time()])+"\n")
        f.flush(); time.sleep(5)
a=threading.Thread(target=noaa); b=threading.Thread(target=ours); a.start(); b.start(); a.join(); b.join()
