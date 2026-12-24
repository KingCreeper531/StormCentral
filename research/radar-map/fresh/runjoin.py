"""nat/<frame>.bin -> maps/<way>/<frame>.npz for the stick, and pairs/<frame>.json. python3 runjoin.py now,one0,f0 [offsets.json tag]"""
import sys,os,json,glob,subprocess,time,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); ways=sys.argv[1]; off=sys.argv[2:3]; tag=sys.argv[3] if len(sys.argv)>3 else ""; only=sys.argv[4].split(",") if len(sys.argv)>4 else None
os.makedirs(H+"/"+os.environ.get("PAIRS","pairs"),exist_ok=True); os.makedirs(H+"/tmp",exist_ok=True); done=set(); K=H+"/tmp/"+os.environ.get("TMPN","k")
while True:
    F=[f for f in sorted(glob.glob(H+"/"+os.environ.get("NAT","nat")+"/*.bin")) if f not in done and time.time()-os.path.getmtime(f)>5]
    for f in F:
        done.add(f); n=os.path.basename(f)[:-4]
        if only and n not in only: continue
        if all(os.path.exists(f"{H}/maps/{w}{tag}/{n}.npz") for w in ways.split(",")): continue
        p=subprocess.run(["nice","-n","19","node","--max-old-space-size=2500",H+"/out/join.mjs",f,K,ways]+off,capture_output=True,text=True,env={**os.environ,**({"NOPAIRS":"1"} if off else {})}); print(n,p.stdout.strip()[-300:],p.stderr[-300:],flush=True)
        for w in ways.split(","):
            os.makedirs(f"{H}/maps/{w}{tag}",exist_ok=True); v=np.fromfile(f"{K}.{w}.raw",np.uint8).reshape(7000,14000); a=np.fromfile(f"{K}.{w}.age",np.uint8).reshape(350,700).astype(np.uint16)*5
            np.savez_compressed(f"{H}/maps/{w}{tag}/{n}.npz",v=v,lat0=55-.0025,lon0=-130+.0025,dlat=.005,dlon=.005,age=a); os.remove(f"{K}.{w}.raw"); os.remove(f"{K}.{w}.age")
        if not off: os.replace(K+".pairs.json",f"{H}/{os.environ.get('PAIRS','pairs')}/{n}.json")
    if len(done)>=30 or (only and not F): break
    time.sleep(10)
