"""Raw Level III files for a frame, as a server would have them at that second. python3 l3.py <frame> <outdir>   -> outdir/*, outdir/list.json, ../keys/<frame>.json"""
import sys,os,json,datetime as dt,time
from concurrent.futures import ThreadPoolExecutor
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../../t"); from s3 import ls,get,ktime,L3
SITES=[s[0] for s in json.load(open(H+"/../radars.json"))]
def there(x):                        # when a file could be read; one put there much later counts as if it had come normally
    k=ktime(x[0]); lag=(x[1]-k).total_seconds(); return k+dt.timedelta(seconds=lag if 0<=lag<600 else 90)
def pick(c,p,T,test):
    r=[]
    for t in ((T-dt.timedelta(hours=1),T) if T.minute<25 else (T,)): r+=ls(L3,f"{c}_{p}_{t:%Y_%m_%d_%H}")
    r=[x for x in r if test(x)]; return max(r,key=lambda x:ktime(x[0])) if r else None
def one(s,T,out):
    c=s[1:]; b=pick(c,"N0B",T,lambda x:there(x)<=T and ktime(x[0])>T-dt.timedelta(minutes=20))
    if not b: return s,None
    kb=ktime(b[0]); o={"N0B":b}; h=pick(c,"N0H",T,lambda x:ktime(x[0])<=kb and ktime(x[0])>kb-dt.timedelta(minutes=12)); e=pick(c,"EET",T,lambda x:there(x)<=T and ktime(x[0])>T-dt.timedelta(minutes=25))
    if h:o["N0H"]=h
    if e:o["EET"]=e
    for x in o.values(): open(out+"/"+x[0],"wb").write(get(L3+"/"+x[0]))
    return s,{p:[x[0],x[2],int((T-ktime(x[0])).total_seconds()),int((x[1]-ktime(x[0])).total_seconds())] for p,x in o.items()}
if __name__=="__main__":
    F={f["id"]:f for f in json.load(open(H+"/../frames.json"))["frames"]}; f=F[sys.argv[1]]; out=sys.argv[2]; os.makedirs(out,exist_ok=True); os.makedirs(H+"/../keys",exist_ok=True)
    T=dt.datetime.strptime(f["time"],"%Y-%m-%dT%H:%M:%SZ"); t0=time.time()
    with ThreadPoolExecutor(8) as ex: r=dict(ex.map(lambda s:one(s,T,out),SITES))
    json.dump(r,open(out+"/list.json","w")); json.dump(r,open(H+"/../keys/"+f["id"]+".json","w"),separators=(",",":")); ok=[v for v in r.values() if v]; a=sorted(v["N0B"][2] for v in ok)
    print(f["id"],len(ok),"radars; without a scan:",[k for k,v in r.items() if not v],"no classes",sum("N0H" not in v for v in ok),"no tops",sum("EET" not in v for v in ok),"| scan age s 10/50/90%",[a[int(len(a)*q)] for q in(.1,.5,.9)],"| %.0f MB, %.0f s"%(sum(x[1] for v in ok for x in v.values())/1e6,time.time()-t0),flush=True)
