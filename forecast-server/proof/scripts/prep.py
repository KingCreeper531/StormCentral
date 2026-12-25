"""Every issue time as arrays on the airports' own hours and days. No scores here."""
import csv,datetime as D,gzip,json,os,pickle,sys,numpy as np
from zoneinfo import ZoneInfo
from scipy.interpolate import CubicSpline
S="."; ST=list(csv.DictReader(open(f"{S}/stations.csv"))); N=len(ST); T0=dict(np.load(f"{S}/terrain.npz")); LAPSE=.0065; UTC=D.timezone.utc
TZ=[ZoneInfo(r["timezone"]) for r in ST]; ROWS={r["issue_utc"]:r for r in csv.DictReader(open(f"{S}/days.csv"))}; NH=260; ND=10
P=lambda s:D.datetime.strptime(s,"%Y-%m-%dT%H%MZ" if ":" not in s and len(s)==16 else "%Y-%m-%dT%H:%MZ").replace(tzinfo=UTC)
def load(f):
    b=gzip.open(f).read(); i=b.index(b"\n"); h=json.loads(b[:i]); a=np.frombuffer(b[i+1:],"<f4").reshape(len(h["keys"]),N,4); return {k:a[n] for n,k in enumerate(h["keys"])}
def bil(a,g): w=T0[g+"_w"]; ok=~np.isnan(a); return np.where(ok.any(1),(np.where(ok,a,0)*w).sum(1)/np.maximum((ok*w).sum(1),1e-9),np.nan)
def temp(a,g): return bil(a-273.15+LAPSE*(T0[g+"_z"]-T0["elev"][:,None]),g)
def curve(hs,v,to,lin=False):
    """hs hours with values v [n,N] -> [N,len(to)]; cubic between the steps, nothing outside them."""
    o=np.argsort(hs); hs=np.array(hs,float)[o]; v=np.stack(v)[o]; to=np.asarray(to,float)
    if lin: r=np.stack([np.interp(to,hs,v[:,s]) for s in range(N)])
    else: r=CubicSpline(hs,v,axis=0)(to).T
    r[:,(to<hs[0])|(to>hs[-1])]=np.nan; return r
def fields(x,k): return [(int(q.split("|")[1]),x[q]) for q in x if q.split("|")[0]==k]
def mids(now):
    out=np.zeros((N,ND+1))
    for s,z in enumerate(TZ):
        d=now.astimezone(z).date()
        for k in range(ND+1): out[s,k]=D.datetime.combine(d+D.timedelta(days=k),D.time(),z).timestamp()
    return out
def byday(h,H,mid,fn,first=0,need=.95):
    """fn over each local day's hours of h [N,NH]; day 0 from now on."""
    out=np.full((N,ND),np.nan)
    for k in range(ND):
        m=(H[None]>=mid[:,k:k+1])&(H[None]<mid[:,k+1:k+2]); g=np.where(m,h,np.nan); n=(m&~np.isnan(h)).sum(1); ok=(n>=(1 if k==0 else 23)*1)&(n>=need*m.sum(1))
        if ok.any(): out[ok,k]=fn(g[ok],axis=1)
    return out
def rainday(r6,t0,H,mid):
    """6-hour amounts {end epoch: [N]} spread evenly over their hours, summed by local day."""
    out=np.zeros((N,ND)); cov=np.zeros((N,ND))
    for e,a in r6.items():
        for j in range(6):
            t=e-3600*j
            for k in range(ND):
                m=(t>mid[:,k])&(t<=mid[:,k+1]); out[m,k]+=a[m]/6; cov[m,k]+=~np.isnan(a[m])
    out[cov<18]=np.nan; return out
def issue(iss):
    row=ROWS[iss]; now=P(iss); name=iss.replace(":",""); H=(np.floor(now.timestamp()/3600)+1+np.arange(NH))*3600; mid=mids(now); o=dict(H=H,mid=mid,now=now.timestamp())
    x=load(f"{S}/x/nbm-{name}.gz"); run=now.replace(hour=0 if now.hour<12 else 12,minute=0).timestamp(); rel=(H-run)/3600
    for k,f,lin in(("t","temp",0),("w","wind",1),("g","gust",1),("c","cloud",1)):
        q=fields(x,f); o["n"+k]=curve([h for h,_ in q],[temp(a,"nbm") if f=="temp" else bil(a,"nbm") for _,a in q],rel,lin)
    o["nt0"]=curve(*zip(*[(h,bil(a-273.15,"nbm")) for h,a in fields(x,"temp")]),rel)
    for f,h0 in(("high",0),("low",12)):
        out=np.full((N,ND),np.nan)
        for h,a in fields(x,f):
            v=temp(a,"nbm"); e=run+h*3600
            for s in range(N):
                d=D.datetime.fromtimestamp(e-(3600 if f=="high" else 0),UTC).date(); k=(d-now.astimezone(TZ[s]).date()).days
                if 0<=k<ND: out[s,k]=v[s]
        o["n"+f]=out
    for f in("rain6","pop6","pop12","snow6","ice6","pop1","rain1"): 
        q=sorted(fields(x,f)); o["E"+f]=np.array([run+h*3600 for h,_ in q]); o["V"+f]=np.stack([bil(a,"nbm") for _,a in q],1)
    m=f"{S}/x/mod-{name}.gz"
    if os.path.exists(m):
        y=load(m); ep=lambda s:D.datetime.strptime(s,"%Y-%m-%dT%HZ").replace(tzinfo=UTC).timestamp(); R,F,Gr=ep(row["hrrr_run"]),ep(row["hrrr_run_first_hours"]),ep(row["gfs_run"])
        def spd(p,g): 
            u,v=dict(fields(y,p+"u")),dict(fields(y,p+"v")); return [(h,bil(np.hypot(u[h],v[h]),g)) for h in u]
        def tt(p,g): return [(h,temp(a,g)) for h,a in fields(y,p+"t")]
        def ser(q,r,lin=0): return curve([h for h,_ in q],[a for _,a in q],(H-r)/3600,lin)
        o["ht"],o["hw"],o["hg"],o["hc"]=ser(tt("h","hrrr"),R),ser(spd("h","hrrr"),R,1),ser([(h,bil(a,"hrrr")) for h,a in fields(y,"hg")],R,1),ser([(h,bil(a,"hrrr")) for h,a in fields(y,"hc")],R,1)
        nt,nw=ser(tt("n","hrrr"),F),ser(spd("n","hrrr"),F,1); o["ht"]=np.where(np.isnan(nt),o["ht"],nt); o["hw"]=np.where(np.isnan(nw),o["hw"],nw)
        o["gt"],o["gw"],o["gg"],o["gc"]=ser(tt("g","gfs"),Gr),ser(spd("g","gfs"),Gr,1),ser([(h,bil(a,"gfs")) for h,a in fields(y,"gg")],Gr,1),ser([(h,bil(a,"gfs")) for h,a in fields(y,"gc")],Gr,1)
        for k in"twgc": o["b"+k]=np.where(np.isnan(o["h"+k]),o["g"+k],o["h"+k])
        r6={}
        for h,a in fields(y,"gr"): r6[Gr+h*3600]=bil(a,"gfs")
        hr=dict(fields(y,"hr"))
        for e in list(r6):
            hh=[int((e-R)/3600)-j for j in range(6)]
            if all(q in hr for q in hh): r6[e]=sum(bil(hr[q],"hrrr") for q in hh)
        o["brain"]=rainday(r6,now,H,mid)
        q=sorted(fields(y,"hs")); o["Ehs"]=np.array([R+h*3600 for h,_ in q]); o["Vhs"]=np.stack([bil(a,"hrrr") for _,a in q],1)
    q=f"{S}/x/hm-{name}.gz"
    if os.path.exists(q):
        y=load(q); R=D.datetime.strptime(row["hrrr_run"],"%Y-%m-%dT%HZ").replace(tzinfo=UTC).timestamp(); v=fields(y,"hm"); o["hm"]=curve([h for h,_ in v],[bil(a,"hrrr") for _,a in v],(H-R)/3600,1)
    o["nrain"]=rainday({e:o["Vrain6"][:,i] for i,e in enumerate(o["Erain6"])},now,H,mid)
    f=f"{S}/ndfd/{now:%Y%m%d%H%M}.pkl"
    if os.path.exists(f):
        z=pickle.load(open(f,"rb")); el={}
        for (e,v),a in z.items(): el.setdefault(e,[]).append((v.replace(tzinfo=UTC).timestamp(),a))
        for e,k in(("temp","t"),("wspd","w"),("wgust","g"),("sky","c")):
            q=sorted(el.get(e,[]),key=lambda p:p[0])
            if len(q)>3: o["f"+k]=curve([p[0]/3600 for p in q],[p[1]-(273.15 if e=="temp" else 0) for p in q],H/3600,e!="temp")
        for e in("maxt","mint"):
            out=np.full((N,ND),np.nan)
            for v,a in el.get(e,[]):
                for s in range(N):
                    k=(D.datetime.fromtimestamp(v-3600,UTC).date()-now.astimezone(TZ[s]).date()).days
                    if 0<=k<ND: out[s,k]=a[s]-273.15
            o["f"+e]=out
        for e in("pop12","qpf","snow"):
            q=sorted(el.get(e,[]),key=lambda p:p[0]); o["E"+"f"+e]=np.array([p[0] for p in q]); o["Vf"+e]=np.stack([p[1] for p in q],1) if q else np.zeros((N,0))
        o["frain"]=rainday({v:a for v,a in el.get("qpf",[])},now,H,mid)
    os.makedirs(f"{S}/p",exist_ok=True); np.savez(f"{S}/p/{name}.npz",**{k:np.asarray(v,"f8" if k[0] in"EHmn" and k in("H","mid","now") or k[0]=="E" else "f4") for k,v in o.items()})
if __name__=="__main__":
    import concurrent.futures as F
    sets=sys.argv[1].split(","); todo=[i for i,r in ROWS.items() if r["used_for"] in sets and os.path.exists(f"{S}/x/nbm-{i.replace(':','')}.gz") and (len(sys.argv)<3 or os.path.exists(f"{S}/x/mod-{i.replace(':','')}.gz")) and not os.path.exists(f"{S}/p/{i.replace(':','')}.npz")]
    with F.ProcessPoolExecutor(3) as x: list(x.map(issue,todo))
    print(len(todo),"made")
