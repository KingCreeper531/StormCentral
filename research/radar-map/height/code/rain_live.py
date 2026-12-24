"""The last hour's rain as it can be shown live: ours (DAA of the best radars) and NOAA's radar-only hour against airport stations' own hourly rain. python3 rain_live.py get | score practice|exam"""
import sys,json,math,os,csv,io; sys.path.insert(0,"."); from s3 import *; import l3p,mrms,numpy as np
from concurrent.futures import ThreadPoolExecutor
RS=json.load(open("../../stick/radars.json")); KA=4/3*6371.; F="../data/g/live.json"; MM=25.4
def polar(la0,lo0,LA,LO):
    p1=math.radians(la0); p2=np.radians(LA); dl=np.radians(LO-lo0); a=np.sin((p2-p1)/2)**2+math.cos(p1)*np.cos(p2)*np.sin(dl/2)**2; return 12742*np.arcsin(np.sqrt(a)),(np.degrees(np.arctan2(np.sin(dl)*np.cos(p2),math.cos(p1)*np.sin(p2)-math.sin(p1)*np.cos(p2)*np.cos(dl)))+360)%360
def stations(T):
    a,b=T-dt.timedelta(minutes=4),T+dt.timedelta(minutes=5); q=[("data","p01i"),("report_type","3")]+[(f"{n}{i}",getattr(t,n)) for i,t in((1,a),(2,b)) for n in("year","month","day","hour","minute")]+[("tz","Etc/UTC"),("format","onlycomma"),("latlon","yes"),("missing","M"),("trace","0.0001")]
    s=get("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?"+urllib.parse.urlencode(q),100).decode("utf8","replace"); r={}
    for x in csv.DictReader(io.StringIO(s)):
        if len(x["station"])!=3 or x["p01i"] in("M",""): continue
        la,lo=float(x["lat"]),float(x["lon"])
        if 24<la<49.6 and -125.5<lo<-66: r[x["station"]]=(la,lo,float(x["p01i"]))
    return r
def one(T):
    S=stations(T); ids=sorted(S); LA=np.array([S[i][0] for i in ids]); LO=np.array([S[i][1] for i in ids]); H=[];D=[];A=[]
    for r in RS: s,a=polar(r[2],r[3],LA,LO); e=math.radians(.5); h=KA*math.cos(e)/np.cos(e+s/KA)-KA+r[4]/1000; h[s>229]=1e9; H.append(h);D.append(s);A.append(a)
    H=np.array(H);D=np.array(D);A=np.array(A); o=np.argsort(H,0)[:4]; V=np.full((4,len(ids)),np.nan); size=0
    def rad(ri):
        s=RS[ri][0][1:]; c=[]
        for d in {T-dt.timedelta(minutes=20),T+dt.timedelta(minutes=5)}: c+=[(abs((dt.datetime.strptime(k[-19:],"%Y_%m_%d_%H_%M_%S")-T).total_seconds()+300),k) for k,m,z in ls(L3,f"{s}_DAA_{d:%Y_%m_%d_%H}")]
        if not c or min(c)[0]>700: return ri,None,0
        try: b=get(L3+"/"+min(c)[1])
        except Exception: return ri,None,0
        try: return ri,l3p.read(b),len(b)
        except ValueError: return ri,dict(D=np.zeros((360,920),np.uint8),offset=0,scale=1),len(b)
        except Exception: return ri,None,0
    with ThreadPoolExecutor(6) as ex:
        for ri,d,n in ex.map(rad,range(len(RS))):
            if d is None or d["D"].shape[1]<900: continue
            size+=n; X=np.pad(d["D"],((0,0),(1,3))).astype(np.float32); v=np.where(X>0,(X-d["offset"])/d["scale"]*.01,0)
            for q in range(4):
                j=np.flatnonzero((o[q]==ri)&(np.take_along_axis(H,o,0)[q]<1e8)); g=(D[ri,j]/.25).astype(int); a=A[ri,j].astype(int)%360; V[q,j]=sum(v[a,np.clip(g+1+w,0,X.shape[1]-1)] for w in(-1,0,1))/3
    f=mrms.newest("RadarOnly_QPE_01H_00.00",T,slack=3)
    if not f: return None
    v,la,lo,st=mrms.read(get(MR+"/"+f[0])); y=np.clip(np.round((la-LA)/st).astype(int),0,v.shape[0]-1); x=np.clip(np.round((LO-lo)/st).astype(int),0,v.shape[1]-1); h=np.take_along_axis(H,o,0)
    print(T,len(ids),"stations",int(sum(S[i][2]>=.01 for i in ids)),"with rain,",round(size/1e6),"MB",flush=True)
    return dict(t=str(T),rows=[[i,*S[i],[None if np.isnan(z) else round(float(z),4) for z in V[:,k]],[round(float(z),2) for z in h[:,k]],round(float(v[y[k],x[k]])/MM,4)] for k,i in enumerate(ids)])
def blend(r,h2=1.5): w=[(math.exp(-(h/h2)**2)+1e-9,z) for z,h in zip(r[4],r[5]) if z is not None and h<1e8]; return sum(a*b for a,b in w)/sum(a for a,b in w) if w else None
if __name__=="__main__":
    days=json.load(open("../data/g/days.json"))
    if sys.argv[1]=="get":
        out=json.load(open(F)) if os.path.exists(F) else []; have={x["t"] for x in out if x}
        for d,s in days:
            for h in (3,9,15,21):
                T=dt.datetime.fromisoformat(d)-dt.timedelta(days=1 if h>12 else 0)+dt.timedelta(hours=h,minutes=54)
                if str(T) in have: continue
                try: x=one(T)
                except Exception as e: print(T,repr(e)[:90],flush=True); continue
                if x: x["set"]=s; out.append(x); json.dump(out,open(F,"w"))
    else:
        ALL=json.load(open(F)); wet={r[0] for x in ALL for r in x["rows"] if r[3]>=.01}; L=[x for x in ALL if x["set"]==sys.argv[2]]; L=[{**x,"rows":[r for r in x["rows"] if r[0] in wet]} for x in L]; M={"ours":lambda r:blend(r),"ours, lowest beam":lambda r:next((z for z in r[4] if z is not None),None),"NOAA radar only":lambda r:r[6],"half and half":lambda r:None if blend(r) is None else (blend(r)+r[6])/2}
        for f in map(float,sys.argv[3:]): M[f"ours x {f}"]=lambda r,f=f:None if blend(r) is None else blend(r)*f; M[f"half x {f}"]=lambda r,f=f:None if blend(r) is None else (blend(r)+r[6])/2*f; M[f"NOAA x {f}"]=lambda r,f=f:r[6]*f
        R=[[(r[3],*[f(r) for f in M.values()]) for r in x["rows"]] for x in L]; R=[np.array([t for t in x if None not in t and min(t)>=0 and max(t)>=.01 and not(t[0]>=1 and max(t[1:])<.1)],float).reshape(-1,len(M)+1) for x in R]; days_=[x["t"][:10] for x in L]; rng=np.random.default_rng(2); I=np.arange(len(R)); dr=[I]+[rng.integers(0,len(R),len(R)) for _ in range(1000)]
        print(len(R),"hours,",sum(len(x) for x in R),"station hours with rain on any of them"); ab=np.array([np.abs(x[:,1:]-x[:,:1]).sum(0) for x in R]); n=np.array([len(x) for x in R]); al=np.concatenate(R); q=np.array([ab[d].sum(0)/n[d].sum() for d in dr]); ref=2
        for i,k in enumerate(M): e=al[:,i+1]-al[:,0]; dq=(q[:,i]-q[:,ref])*MM; print(f"{k:20s} error {np.abs(e).mean()*MM:.2f} mm, rms {np.sqrt((e**2).mean())*MM:.2f}, total {100*al[:,i+1].sum()/al[:,0].sum():.0f}%, corr {np.corrcoef(al[:,i+1],al[:,0])[0,1]:.3f} | vs NOAA {dq[0]:+.3f} ({np.percentile(dq[1:],2.5):+.3f} to {np.percentile(dq[1:],97.5):+.3f}), better in {int((ab[:,i]<ab[:,ref]).sum())} of {len(R)} hours")
