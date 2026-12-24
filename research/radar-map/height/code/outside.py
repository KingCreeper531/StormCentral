"""Alaska, Hawaii, Puerto Rico and Guam: our lowest beam (N0B cleaned as in PLAN.md) and NOAA's maps for those places against airport stations, the measuring stick's way. python3 outside.py [n]"""
import sys,json,math,os,random,re; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE); from s3 import *; import l3p,mrms,numpy as np,urllib.parse
from concurrent.futures import ThreadPoolExecutor
SC=HERE+"/../../stick/code/"; REG=dict(ALASKA=["AK_ASOS",["ABC","ACG","AEC","AHG","AIH","AKC","APD"]],HAWAII=["HI_ASOS",["HKI","HKM","HMO","HWA"]],CARIB=["PR_ASOS",["JUA"]],GUAM=["GU_ASOS",["GUA"]]); KA=4/3*6371.
src=open(SC+"stations.py").read().split("def reports(")[0].replace("from scan_days import pull","").replace("os.path.dirname(os.path.abspath(__file__))","'"+HERE+"'").replace('if len(s)!=3 or not(24<la<49.6 and -125.5<lo_<-66): continue',"")
NET=[""]
def pull(t0,t1,data,types,latlon=True):
    q=[("network",NET[0])]+[("data",d) for d in data]+[("report_type",str(k)) for k in types]+[(f"{n}{i}",getattr(t,n)) for i,t in((1,t0),(2,t1)) for n in("year","month","day","hour","minute")]+[("tz","Etc/UTC"),("format","onlycomma"),("latlon","yes"),("elev","yes")]
    time.sleep(.3); return get("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?"+urllib.parse.urlencode(q),100).decode("utf8","replace")
ns=dict(pull=pull,__name__="x"); exec(src,ns)
def ktime(k): return dt.datetime.strptime(k[-19:],"%Y_%m_%d_%H_%M_%S")
def last(s,p,T,back=15): c=[k for h in{T-dt.timedelta(minutes=back),T} for k,m,z in ls(L3,f"{s}_{p}_{h:%Y_%m_%d_%H}") if T-dt.timedelta(minutes=back)<=ktime(k)<=T-dt.timedelta(seconds=80)]; return max(c,key=ktime) if c else None
def radar(s,T):
    k=last(s,"N0B",T)
    if not k: return None
    try: b=l3p.read(get(L3+"/"+k))
    except Exception: return None
    o=dict(b=b,age=(T-ktime(k)).total_seconds(),h=None,e=None)
    for p,n in(("N0H","h"),("EET","e")):
        k=last(s,p,T,25)
        try: o[n]=l3p.read(get(L3+"/"+k)) if k else None
        except Exception: pass
    return o
def polar(la0,lo0,la,lo):
    p1,p2=math.radians(la0),math.radians(la); dl=math.radians(lo-lo0); a=math.sin((p2-p1)/2)**2+math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2; return 12742*math.asin(math.sqrt(a)),(math.degrees(math.atan2(math.sin(dl)*math.cos(p2),math.cos(p1)*math.sin(p2)-math.sin(p1)*math.cos(p2)*math.cos(dl)))+360)%360
def ours(R,la,lo,far):
    best=None
    for r in R:
        b=r["b"]; d,a=polar(b["lat"],b["lon"],la,lo)
        if d>far: continue
        h=KA*math.cos(math.radians(.5))/math.cos(math.radians(.5)+d/KA)-KA+b["h"]
        if best is None or h<best[0]: best=(h,r,d,a)
    if not best: return None
    h,r,d,a=best; b=r["b"]; g=int(d/.25); n=b["D"].shape[0]; i=int(a*n/360)%n; w=b["D"][np.arange(i-2,i+3)%n][:,max(0,g-4):g+5]; v=b["D"][i,min(g,b["D"].shape[1]-1)]; z=-32+(int(v)-2)/2 if v>1 else -99
    if z<5: return -99,d
    top=0
    if r["e"] is not None: x=int(r["e"]["D"][int(a)%360,min(int(d),r["e"]["D"].shape[1]-1)])&127; top=x-2 if x>1 else 0
    ok=top>=18
    if r["h"] is not None and g<r["h"]["D"].shape[1] and not ok:
        c=r["h"]["D"][np.arange(int(a)-2,int(a)+3)%360][:,max(0,g-4):g+5]; good=((c>=30)&(c<140)).sum()-((c==10)|(c==20)).sum(); sure=good-2*(c==80).sum(); ok=sure>0 or (good>0 and top>=10)
    elif not ok: ok=top>=10
    return (z if ok and (w>1).sum()>=9 else -99),d
if __name__=="__main__":
    n=int(sys.argv[1]); random.seed(20261224); T0=dt.datetime(2026,1,3); times=sorted(T0+dt.timedelta(minutes=random.randrange(0,505000)) for _ in range(n)); p=HERE+"/../data/outside.json"; out=json.load(open(p)) if os.path.exists(p) else []; have={(x[0],x[1]) for x in out}
    for T in times:
        for reg,(net,sites) in REG.items():
            if (reg,str(T)) in have: continue
            NET[0]=net
            try: S=ns["frame_truth"](T)["stations"]
            except Exception as e: print(reg,T,str(e)[:80]); continue
            with ThreadPoolExecutor(4) as ex: R=[r for r in ex.map(lambda s:radar(s,T),sites) if r]
            N={}
            for q in("MergedBaseReflectivityQC_00.50","SeamlessHSR_00.00"):
                f=mrms.newest(q,T-dt.timedelta(seconds=120),reg,slack=5)
                if f:
                    try: N[q]=mrms.read(get(MR+"/"+f[0]))
                    except Exception: pass
            rows=[]
            for s in S:
                a=s["line"][70]; o=ours(R,s["lat"],s["lon"],230)
                if a=="?" or o is None or len(N)<2: continue
                v=[float(x[0][int(round((x[1]-s["lat"])/x[3])),int(round((s["lon"]-x[2])/x[3]))]) if 0<=round((x[1]-s["lat"])/x[3])<x[0].shape[0] and 0<=round((s["lon"]-x[2])/x[3])<x[0].shape[1] else -999 for x in N.values()]
                rows.append([s["id"],int(a!="."),a,o[0],v[0],v[1],round(o[1])])
            out.append([reg,str(T),rows]); print(reg,T,len(R),"radars",len(rows),"stations",sum(r[1] for r in rows),"wet",flush=True)
        json.dump(out,open(p,"w"))
