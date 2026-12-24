"""The winter test, by RULES-WINTER.md: says for each condition whether it holds. Opened once. python3 code/wintest.py <set.json> <maps folder>"""
import sys,json,re,subprocess,os; sys.path.insert(0,"code"); import numpy as np,noaa; from scipy import ndimage as nd; from net import *
from score import moment,report
from raw import MP
S,D=sys.argv[1:3]; F=json.load(open(S))["frames"]
for f in F:
    for p in(f"{D}/{f['id']}.v2.grid",f"{D}/{f['id']}.st",f"truth/{f['id']}.json.gz",f"raw/{f['id']}/base.gz",f"raw/{f['id']}/hsr.gz",f"data/sbw/{f['id']}.json"): assert os.path.exists(p),p
    assert os.path.exists(f"raw/{f['id']}/hrrr_zero2"),f["id"]
R=[moment(f["id"],D,["v2"]) for f in F]; case=[f["case"] for f in F]; sc,res=report(R,case,["v2"]); ok=[]
def say(t,b): ok.append(b); print(("HOLDS  " if b else "FAILS  ")+t)
rg=lambda x:"%+.1f (%+.1f to %+.1f)"%(x[0],*np.percentile(x[1:],[2.5,97.5])); print("\nWhat decides")
for cut in(5,15):
    C=np.arange(cut,61,.5); T={n:sc.tab(n,C) for n in("NOAA base","NOAA lowest","v2")}
    for r in("NOAA base","NOAA lowest"):
        q=np.minimum(T["v2"][1][:,0],T[r][1][:,0]); f=lambda m:np.array([np.interp(q[k],T[m][1][k,::-1],T[m][0][k,::-1]) for k in range(len(q))]); e=f("v2")-f(r); say("(a) %d dBZ, rain seen at equally many dry places, ours minus %s: %s"%(cut,r,rg(e)),np.percentile(e[1:],2.5)>0)
    d=res[cut]["v2"]-res[cut]["NOAA base"]; say("(b) %d dBZ, old score, ours minus NOAA base: %s, limit -%d"%(cut,rg(d),1 if cut==5 else 2),d[0]>=-(1 if cut==5 else 2))
LA=54.995-np.arange(3500)/100; LO=-129.995+np.arange(7000)/100; K2=1.112**2*np.cos(np.radians(LA)); false=[]; asked=0; os.makedirs("maps/near",exist_ok=True)
def around(f):
    """NOAA's strongest echo of both maps in every file from 5 minutes before to 5 after"""
    T=dt.datetime.strptime(f["time"],"%Y-%m-%dT%H:%M:%SZ"); m=None
    for k,(p,_) in MP.items():
        for t in sorted({(T+dt.timedelta(minutes=x)).replace(minute=0,second=0) for x in(-5,5)}):
            for x in ls(MR,f"CONUS/{p}/{t:%Y%m%d}/MRMS_{p}_{t:%Y%m%d-%H}"):
                a=dt.datetime.strptime(re.search(r"_(\d{8}-\d{6})\.",x[0])[1],"%Y%m%d-%H%M%S")
                if abs((a-T).total_seconds())<=300:
                    n="maps/near/"+x[0].split("/")[-1]
                    if not os.path.exists(n): keep(n,get(MR+"/"+x[0]),10000)
                    
                    try: g=noaa.read(n)
                    except Exception: print("broken in NOAA's archive, left aside:",n); continue
                    m=g if m is None else np.maximum(m,g)
    return m
for f in F:
    o=noaa.lev(np.fromfile(f"{D}/{f['id']}.v2.grid",np.uint8).reshape(3500,7000)); big=np.nan_to_num(o,nan=-99)>=45
    l,n=nd.label(big,np.ones((3,3)))
    if not n: continue
    shown=np.maximum(noaa.read(f"raw/{f['id']}/base.gz"),noaa.read(f"raw/{f['id']}/hsr.gz")); more=None; box=nd.find_objects(l); km2=nd.sum(np.broadcast_to(K2[:,None],big.shape),l,range(1,n+1))
    for q in range(1,n+1):
        if km2[q-1]<1: continue
        b=box[q-1]; y,x=np.nonzero(l[b]==q); y=y+b[0].start; x=x+b[1].start
        w=int(np.ceil(10/(1.112*np.cos(np.radians(LA[y].max()))))); s=(slice(max(0,y.min()-9),y.max()+10),slice(max(0,x.min()-w),x.max()+w+1)); Y,X=np.meshgrid(np.arange(3500)[s[0]],np.arange(7000)[s[1]],indexing="ij")
        def strongest(g):
            j,i=np.nonzero(g[s]>=30)
            if not len(j): return False
            a,b_=Y[j,i],X[j,i]; return any((((a-v)*1.112)**2+((b_-u)*1.112*np.cos(np.radians(LA[v])))**2).min()<=100 for v,u in zip(y,x))
        if strongest(shown): continue
        asked+=1
        if more is None: more=around(f); more=shown if more is None else more
        if not strongest(more):
            w3=int(np.ceil(3/(1.112*np.cos(np.radians(LA[y].max())))))
            g3=np.maximum(shown,more)[max(0,y.min()-3):y.max()+4,max(0,x.min()-w3):x.max()+w3+1]; false.append((f["id"],round(float(LA[int(y.mean())]),2),round(float(LO[int(x.mean())]),2),round(float(km2[q-1]),1),float(o[y,x].max()),round(max(-99.,float(g3.max())),1)))
from proof import excuse
time_={f["id"]:f["time"] for f in F}; good=[]; rest=[]
for x in false: e,why=excuse(x[0],time_[x[0]],x[1],x[2],x[5]); (good if e else rest).append((x,why))
n=len({x[0] for x,_ in good}); print("patches of 45+ that NOAA's maps don't have (id, lat, lon, km2, ours, NOAA within 3 km):",len(false),"in",len({x[0] for x in false}),"moments | excused, rain by the radars' own proof:",len(good),"in",n,"moments | not excused:",len(rest)); [print("       excused:",*x) for x in good]; [print("       COUNTS AS FALSE:",*x) for x in rest]
say("(c) false storms: %d WITHOUT the exception, %d with it. Moments that needed it: %d, at most 8"%(len(false),len(rest),n),not rest and n<=8)
run=lambda *a:subprocess.run([sys.executable,*a],capture_output=True,text=True,check=True).stdout
j=run("code/farmjudge.py",D,"v2",S); m=re.search(r"cores kept: ([\d.]+)% of (\d+) km2; over always-echo places ([\d.]+)% of (\d+)",j); say("(d) cores kept %s%% of %s km2, over places that always echo %s%% of %s"%m.groups(),float(m[1])>=98 and (float(m[3])>=96 or int(m[4])==0))
from toostrong import one as strong_one
from concurrent.futures import ProcessPoolExecutor
with ProcessPoolExecutor(4) as ex: Q=[q for _,q in ex.map(strong_one,[(f["id"],D,["v2"]) for f in F])]
sh=lambda k:100*sum(q[k][0] for q in Q)/max(1,sum(q[k][2] for q in Q)); say("(f) shown too strong: ours %.2f%% of its 45+ against both maps, NOAA lowest against base %.2f%%. (Beside it: ours against base alone %.2f%%, against lowest alone %.2f%%)"%(sh("v2"),sh("NOAA lowest against base"),sh("v2 against base only"),sh("v2 against lowest only")),sh("v2")<=sh("NOAA lowest against base"))
h=run("code/holes.py",D); say("(e) "+h.split("\n")[0],int(re.search(r"with 6 km around in (\d+)",h)[1])==0 and int(re.search(r"; (\d+) warnings",h)[1])>=10)
print("\nRESULT:","from October to April the map may be switched on" if all(ok) else "the map isn't switched on anywhere"); print("\n"+j+"\n"+h)
