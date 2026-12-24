"""The stick's moments again with the scan before: python3 fetch_nat.py [frame ...] -> nat/<frame>.bin (practice moments only)"""
import sys,os,json,shutil,subprocess,time,datetime as dt
H=os.path.dirname(os.path.abspath(__file__)); K=H+"/../stick/"; sys.path.insert(0,H+"/../../t"); from s3 import *; from concurrent.futures import ThreadPoolExecutor
F=[f for f in json.load(open(K+"frames.json"))["frames"] if f["set"]=="practice"]; os.makedirs(H+"/nat_old",exist_ok=True)
for f in F:
    if len(sys.argv)>1 and f["id"] not in sys.argv[1:]: continue
    out=H+"/nat_old/"+f["id"]+".bin"
    if os.path.exists(out): continue
    t0=time.time(); keys=json.load(open(K+"keys/"+f["id"]+".json")); raw=H+"/tmp/nat_old"; shutil.rmtree(raw,ignore_errors=True); os.makedirs(raw)
    def one(a):
        s,k=a
        if not k: return s,None
        n=k["N0B"][0]; t=ktime(n); r=[]
        for h in {t.strftime("%Y_%m_%d_%H"),(t-dt.timedelta(minutes=12)).strftime("%Y_%m_%d_%H")}: r+=ls(L3,f"{s[1:]}_N0B_{h}")
        r=[x[0] for x in r if 240<=(t-ktime(x[0])).total_seconds()<=720]; o=dict(N0B=n,age=k["N0B"][2]); 
        for p in("N0H","EET"):
            if k.get(p): o[p]=k[p][0]
        if r: b=max(r,key=ktime); o["old"]=b; o["oldH"]=b.replace("_N0B_","_N0H_"); o["dt"]=(t-ktime(b)).total_seconds()
        for q in("N0B","N0H","EET","old","oldH"):
            if q in o:
                try: open(raw+"/"+o[q],"wb").write(get(L3+"/"+o[q]))
                except Exception: del o[q]
        return s,(o if "N0B" in o else None)
    with ThreadPoolExecutor(8) as ex: r={s:o for s,o in ex.map(one,keys.items()) if o}
    json.dump(r,open(raw+"/list.json","w")); mb=sum(os.path.getsize(raw+"/"+x) for x in os.listdir(raw))/1e6
    p=subprocess.run(["nice","-n","19","node","--max-old-space-size=2000",H+"/out/natprep.mjs",raw,out],capture_output=True,text=True,env={**os.environ,"OLD":"1"}); shutil.rmtree(raw,ignore_errors=True); print(f["id"],"%.0f MB in"%mb,p.stdout.strip()[-260:],p.stderr[-300:],"%.0f s"%(time.time()-t0),flush=True)
