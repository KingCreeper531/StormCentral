"""Files for one hour at an airport radar. python3 nowget.py <n> -> now/<n>/ + now/<n>/in.json"""
import sys,json,os,re; sys.path.insert(0,"code"); from net import *; import numpy as np,l3read as X; from concurrent.futures import ThreadPoolExecutor
from raw import there; m=dt.timedelta; R=[r for r in json.load(open("data/radars.json")) if os.path.exists(f"tab/{r[0][1:]}.bin")]
KA=4/3*6371.; e5=np.radians(.5); clim=lambda k:KA*np.cos(e5)/np.cos(e5+k/KA)-KA
KM=lambda a,b,A,B:12742*np.arcsin(np.sqrt(np.sin(np.radians(A-a)/2)**2+np.cos(np.radians(a))*np.cos(np.radians(A))*np.sin(np.radians(B-b)/2)**2))
def hours(a,b):
    t=a.replace(minute=0,second=0)
    while t<=b: yield t; t+=m(hours=1)
def L(c,p,a,b): return [x for t in hours(a,b) for x in ls(L3,f"{c}_{p}_{t:%Y_%m_%d_%H}") if a<=ktime(x[0])<=b]
def main(n):
    ev=json.load(open("data/now.json"))[n]; d=f"now/{n}"; os.makedirs(d,exist_ok=True)
    if os.path.exists(d+"/in.json"): return
    T0=dt.datetime.strptime(ev["time"],"%Y-%m-%dT%H:%M:%SZ"); T1=T0+m(hours=1); tz=[x for x in L(ev["airport"],"TZ0",T0,T1) if x[2]>3000]; pick=sorted({min(range(len(tz)),key=lambda i:abs((ktime(tz[i][0])-T0).total_seconds()-60*u)) for u in(3,13,23,33,43,53)}); tz=[tz[i] for i in pick]
    def save(k):
        if not os.path.exists(d+"/"+k): open(d+"/"+k,"wb").write(get(L3+"/"+k))
        return k
    with ThreadPoolExecutor(16) as ex:
        list(ex.map(save,[x[0] for x in tz])); q=X.read(open(d+"/"+tz[0][0],"rb").read()); la,lo=q["lat"],q["lon"]
        y=np.arange(-60,61,10); yy,xx=np.meshgrid(y,y); gla=la+yy/111.2; glo=lo+xx/111.2/np.cos(np.radians(gla)); near=[r for r in R if KM(la,lo,r[2],r[3])<330]; a=T0-m(minutes=25)
        N=dict(zip([r[0] for r in near],ex.map(lambda r:L(r[0][1:],"N0B",a,T1),near))); on=[r for r in near if len(N[r[0]])>=6]; h=np.array([r[4]/1000+clim(KM(gla,glo,r[2],r[3])) for r in on]); own=[on[i] for i in np.unique(h.argmin(0))]
        P=("N0H","N0C","EET","N1B","N1H"); F=dict(zip([(r[0],p) for r in own for p in P],ex.map(lambda rp:L(rp[0][0][1:],rp[1],a,T1),[(r,p) for r in own for p in P])))
        M=[]
        for x in tz:
            te=ktime(x[0])+m(seconds=8); o={}
            for r in own:
                H={y[0][-19:]:y for y in F[r[0],"N0H"] if there(y)+m(seconds=8)<=te}; c=[y for y in N[r[0]] if there(y)+m(seconds=8)<=te and y[0][-19:] in H]
                if not c or te-ktime(c[-1][0])>m(minutes=12): continue
                b=c[-1]; z={"N0B":b[0],"N0H":H[b[0][-19:]][0]}; tb=ktime(b[0])
                for y in c[:-1]:
                    if m(minutes=4)<=tb-ktime(y[0])<=m(minutes=12): z["N0B-"]=y[0]; z["N0H-"]=H[y[0][-19:]][0]
                for p in P[1:]:
                    k=[y for y in F[r[0],p] if there(y)<=te and ktime(y[0])>te-m(minutes=20)]
                    if k: z[p]=k[-1][0]
                o[r[0]]=z
            g={}
            for k,(p,norm) in {"base":("MergedBaseReflectivityQC_00.50",66),"hsr":("SeamlessHSR_00.00",70)}.items():
                b=[]
                for t in(te-m(hours=1),te):
                    for y in ls(MR,f"CONUS/{p}/{t:%Y%m%d}/MRMS_{p}_{t:%Y%m%d-%H}"):
                        f=dt.datetime.strptime(re.search(r"_(\d{8}-\d{6})\.",y[0]).group(1),"%Y%m%d-%H%M%S"); lag=(y[1]-f).total_seconds()
                        if f+m(seconds=lag if 0<=lag<300 else norm)<=te: b.append((f,y[0]))
                f,key=max(b); fn=f"{k}-{f:%H%M%S}.gz"
                if not os.path.exists(d+"/"+fn): open(d+"/"+fn,"wb").write(get(MR+"/"+key))
                g[k]=[fn,(te-f).total_seconds()]
            M.append(dict(t=te.replace(tzinfo=dt.timezone.utc).timestamp()*1000,tz=x[0],radars=o,noaa=g))
        list(ex.map(save,sorted({k for x in M for o in x["radars"].values() for k in o.values()})))
    json.dump(dict(ev=ev,lat=la,lon=lo,own=[r[0] for r in own],moments=M),open(d+"/in.json","w")); print(n,ev["airport"],ev["time"],[r[0] for r in own],len(M),flush=True)
if __name__=="__main__":
    for n in range(24):
        try: main(n)
        except Exception as e: print(n,"failed",repr(e)[:200],flush=True)
