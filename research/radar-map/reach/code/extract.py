"""What every radar saw around every point of a frame, on all its tilts. Points = the stick's stations, plus places in the middle of clear dry weather
(every station within 100 km says clear sky and dry all hour, nearest within 60 km), where any echo on a map is false.
python3 extract.py <stick folder> [frame ...]  -> ../data/x/<frame>.npz. Files stay in memory, only what was in the bucket at that second is used."""
import os,sys,json,time,math,datetime as dt,numpy as np
from concurrent.futures import ThreadPoolExecutor
H=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(sys.argv[1]); sys.path.insert(0,ROOT+"/code"); sys.path.insert(0,H+"/../../../t")
import stick as K, l3read as X; from s3 import ls,get,ktime,L3; from l3 import there
RADARS=json.load(open(H+"/../../stick/radars.json")); BL=np.load(H+"/../data/block.npz")["b"]; KA=4/3*6371.
TD="BOS BWI CLT CMH CVG DAL DAY DCA DEN DFW DTW EWR FLL HOU IAD IAH IDS JFK LAS LVE MCI MCO MDW MEM MIA MKE MSP OKC ORD PBI PHL PHX PIT RDU SDF SLC TPA TUL ADW BNA ICH MSY STL TJU".split()
P=["N0B","N0H","N0C","EET","NAB","NAH","N1B","N1H","NBB","N2B","N3B"]
def disc(r,s): a=np.arange(-r,r+1e-6,s); y,x=np.meshgrid(a,a); m=y*y+x*x<=r*r+1e-6; return y[m],x[m]
DISC={1:disc(1.2,.4),4:disc(4,1.),12:disc(12,3.),30:disc(30,7.5)}
def polar(la0,lo0,la,lo):
    p1,p2=math.radians(la0),np.radians(la); dl=np.radians(lo-lo0); a=np.sin((p2-p1)/2)**2+math.cos(p1)*np.cos(p2)*np.sin(dl/2)**2; k=2*6371*np.arcsin(np.sqrt(a))
    return k,(np.degrees(np.arctan2(np.sin(dl)*np.cos(p2),math.cos(p1)*np.sin(p2)-math.sin(p1)*np.cos(p2)*np.cos(dl)))+360)%360
def gates(d,k,az):
    phi=k/KA; sl=KA*np.sin(phi)/np.cos(math.radians(d["el"])+phi); g=np.floor(sl/d["gate"]).astype(int)-d["first"]; r=d["lut"][(az*10).astype(int)%3600]; return r,g,(g>=0)&(g<d["D"].shape[1])&(r>=0)
def raw(d,p,dg=0,dr=0): r,g,ok=p; n,m=d["D"].shape; g=g+dg; ok=ok&(g<m); return np.where(ok,d["D"][(np.where(ok,r,0)+dr)%n,np.clip(g,0,m-1)],0)
X.GATE.update({135:1.,161:.25,165:.25}); D0=np.array([-99.]*2+[-32+i/2 for i in range(254)])
def rd(b):
    """like l3read.read, also classes (165), correlation (161) and tops (135)"""
    d=X.read(b); return d
def dbz(d): t=np.where(d["tab"]<-90,-99,d["tab"]); t[:2]=-99; return t
def mean(v,none=-10.): return np.where(v<none,none,v).mean(1)
def feats(o,la,lo,ev,i):
    """o: this radar's scans; la,lo,ev: points -> dict of columns"""
    b=o["N0B"]; f={}; q={r:polar(b["lat"],b["lon"],la[:,None]+y[None]/111.2,lo[:,None]+x[None]/111.2/np.cos(np.radians(la))[:,None]) for r,(y,x) in DISC.items()}; k0,a0=polar(b["lat"],b["lon"],la,lo); f["km"]=k0; f["az"]=a0
    e=math.radians(b["el"]); f["hmsl"]=b["h"]+KA*math.cos(e)/np.cos(e+k0/KA)-KA; f["hagl"]=f["hmsl"]-ev/1000; f["el"]=np.full(len(la),b["el"])
    ai=(a0*2).astype(int)%720; ki=np.clip(np.round(k0).astype(int)-1,0,459)
    for j in range(6): f[f"blk{j}"]=BL[i,j,ai,ki]
    t=dbz(b)
    f["v"]=t[raw(b,gates(b,k0,a0))]
    for r in DISC:
        p=gates(b,*q[r]); v=t[raw(b,p)]; f[f"e{r}"]=(v>-90).mean(1); f[f"m{r}"]=mean(v)
        for c in(0,5,15,25): f[f"f{c}_{r}"]=(v>=c).mean(1)
        if r==1: f["med1"]=np.median(np.where(v<-32,-33,v),1); f["max1"]=v.max(1)
        if r==4:
            for nm,w in(("tg",t[raw(b,p,dg=1)]),("tr",t[raw(b,p,dr=1)])): ok=(v>-90)&(w>-90); f[nm]=np.where(ok,np.abs(v-w),0).sum(1)/np.maximum(ok.sum(1),1)
    if "N0H" in o:
        h=o["N0H"]
        for r in(1,4,12):
            c=raw(h,gates(h,*q[r]))
            for nm,s in(("bio",(10,)),("clu",(20,)),("ice",(30,40,50)),("rain",(60,70)),("big",(80,)),("hail",(90,100,110,120)),("unk",(140,))): f[f"{nm}{r}"]=np.isin(c,s).mean(1)
    if "N0C" in o:
        h=o["N0C"]; t2=h["cc"]
        for r in(1,4): c=t2[raw(h,gates(h,*q[r]))]; ok=c>0; n=np.maximum(ok.sum(1),1); f[f"cc{r}"]=np.where(ok,c,0).sum(1)/n; f[f"cch{r}"]=((c>.97)&ok).sum(1)/n; f[f"ccl{r}"]=((c<.85)&ok).sum(1)/n
    if "EET" in o:
        h=o["EET"]
        for r in(4,12): c=h["top"][raw(h,gates(h,*q[r]))]; f[f"topx{r}"]=c.max(1); f[f"topm{r}"]=c.mean(1)
    for j,n in enumerate(("NAB","N1B","NBB","N2B","N3B")):
        if n not in o: continue
        d=o[n]; t=dbz(d); f["v"+n]=t[raw(d,gates(d,k0,a0))]; f["m1"+n]=mean(t[raw(d,gates(d,*q[1]))]); v=t[raw(d,gates(d,*q[4]))]; f["m4"+n]=mean(v); f["f5"+n]=(v>=5).mean(1); f["e4"+n]=(v>-90).mean(1); v=t[raw(d,gates(d,*q[12]))]; f["f5w"+n]=(v>=5).mean(1); f["el"+n]=np.full(len(la),d["el"])
    for n in("NAH","N1H"):
        if n in o:
            c=raw(o[n],gates(o[n],*q[4]))
            for nm,s in(("bio",(10,)),("clu",(20,)),("ice",(30,40,50)),("rain",(60,70)),("big",(80,))): f[nm+n]=np.isin(c,s).mean(1)
    return f
def tdfeats(o,la,lo):
    f={}
    for n,d in o.items():
        t=dbz(d); k0,a0=polar(d["lat"],d["lon"],la,lo); f["km"]=k0; f["v"+n]=t[raw(d,gates(d,k0,a0))]; f["h"+n]=KA*math.cos(math.radians(d["el"]))/np.cos(math.radians(d["el"])+k0/KA)-KA
        for r in DISC:
            y,x=DISC[r]; p=gates(d,*polar(d["lat"],d["lon"],la[:,None]+y[None]/111.2,lo[:,None]+x[None]/111.2/np.cos(np.radians(la))[:,None])); v=t[raw(d,p)]; f[f"m{r}{n}"]=mean(v); f[f"f5_{r}{n}"]=(v>=5).mean(1); f[f"f15_{r}{n}"]=(v>=15).mean(1); f[f"e{r}{n}"]=(v>-90).mean(1)
    return f
def u16f(hi,lo): return np.frombuffer(np.array([hi&0xffff,lo&0xffff],">u2").tobytes(),">f4")[0]
def load(p,k):
    try:
        b=get(L3+"/"+k); d=rd(b)
        if p[2]=="C":
            i=b.index(b"\r\r\n",20)+3; th=np.frombuffer(b[i+60:i+92],">u2"); s,of=u16f(th[0],th[1]),u16f(th[2],th[3]); c=(np.arange(256)-of)/s; c[:int(th[6])]=0; c[int(th[5])+1:]=0; d["cc"]=c
        if p=="EET":
            i=b.index(b"\r\r\n",20)+3; th=np.frombuffer(b[i+60:i+92],">u2"); c=((np.arange(256)&th[0])-float(th[2]))/max(1,th[1]); c[:2]=0; d["top"]=np.clip(c,0,70); d["el"]=0.
        return d,len(b)
    except Exception as e: return None,0
def newest(c,p,T,test,back):
    r=[]
    for t in ((T-dt.timedelta(hours=1),T) if T.minute<back else (T,)): r+=ls(L3,f"{c}_{p}_{t:%Y_%m_%d_%H}")
    r=[x for x in r if test(x)]; return max(r,key=lambda x:ktime(x[0])) if r else None
def fetch(s,T):
    c=s[1:]; m=dt.timedelta; b=newest(c,"N0B",T,lambda x:there(x)<=T and ktime(x[0])>T-m(minutes=12),25)
    if not b: return None
    kb=ktime(b[0]); o={}; n=0; age={}
    for p in P:
        x=b if p=="N0B" else newest(c,p,T,(lambda x:ktime(x[0])<=kb and ktime(x[0])>kb-m(minutes=12)) if p in("N0H","N0C") else (lambda x:there(x)<=T and ktime(x[0])>T-m(minutes=20)),25)
        if not x: continue
        d,l=load(p,x[0]); n+=l
        if d: o[p]=d; age[p]=(T-ktime(x[0])).total_seconds()
    return (o,age,n) if "N0B" in o else None
def tfetch(t,T):
    o={}; n=0
    for p in("TZ0","TZL"):
        x=newest(t,p,T,lambda x:there(x)<=T and ktime(x[0])>T-dt.timedelta(minutes=12),13)
        if x:
            d,l=load(p,x[0]); n+=l
            if d: o[p]=d
    return o,n
def clear_points(t,rng,n=2500):
    """places in the middle of clear dry weather"""
    dry=np.array([set(l)<={".","?"} for l in t["line"]])&t["clear"]; la,lo=np.meshgrid(np.arange(25.2,49.,.2),np.arange(-124.4,-67,.2)); la,lo=la.ravel(),lo.ravel(); near=np.full(la.size,1e9); cnt=np.zeros(la.size,int); bad=np.zeros(la.size,bool)
    for a,b,d in zip(t["lat"],t["lon"],dry): k=K.km(a,b,la,lo); m=k<=100; cnt+=m; bad|=m&(not d); near=np.minimum(near,k)
    ok=np.flatnonzero((cnt>=3)&~bad&(near<=60)); tot=len(ok)
    if tot>n: ok=rng.choice(ok,n,replace=False)
    return la[ok],lo[ok],tot
if __name__=="__main__":
    F=[f for f in json.load(open(ROOT+"/frames.json"))["frames"] if f["set"]!="exam"]; os.makedirs(H+"/../data/x",exist_ok=True); PL=json.load(K.gzip.open(ROOT+"/places.json.gz"))
    for f in F:
        if len(sys.argv)>2 and f["id"] not in sys.argv[2:]: continue
        out=H+f"/../data/x/{f['id']}.npz"
        if os.path.exists(out) or not os.path.exists(f"{ROOT}/truth/{f['id']}.json.gz"): continue
        t0=time.time(); c0=time.process_time(); t=K.truth(f); T=K.when(f); cla,clo,tot=clear_points(t,np.random.default_rng(1)); la=np.r_[t["lat"],cla]; lo=np.r_[t["lon"],clo]; ns=len(t["lat"]); ev=np.r_[[PL[i]["elev"] for i in t["id"]],np.zeros(len(cla))]
        S=np.array([[r[2],r[3],r[4]+22] for r in RADARS]); km=np.array([K.km(la,lo,a,b) for a,b in S[:,:2]]); e=math.radians(.5); h=S[:,2,None]/1000+KA*math.cos(e)/np.cos(e+km/KA)-KA; h[km>455]=99
        cols={}; PT=[]; RA=[]; AG=[]; byt=0; live=np.zeros(len(RADARS),bool); parts=[]
        with ThreadPoolExecutor(10) as ex:
            # which radars are on the air decides whose turn it is, so ranks are made afterwards: every radar among the 9 lowest beams (6 for clear places) is looked at
            order=np.argsort(np.argsort(h,0),0); fut={i:ex.submit(fetch,r[0],T) for i,r in enumerate(RADARS)}; tf={x:ex.submit(tfetch,x,T) for x in TD}
            for i in range(len(RADARS)):
                g=fut[i].result(); fut[i]=None
                if g is None: continue
                o,age,n=g; byt+=n; live[i]=True; m=np.flatnonzero((h[i]<90)&(order[i]<np.where(np.arange(len(la))<ns,9,6)))
                if not len(m): continue
                q=feats(o,la[m],lo[m],ev[m],i); q["age"]=np.full(len(m),age["N0B"]); q["ageEET"]=np.full(len(m),age.get("EET",-1)); q["age1"]=np.full(len(m),age.get("N1B",-1)); parts.append((m,i,q))
            names=sorted({k for _,_,q in parts for k in q}); A=np.concatenate([np.stack([np.asarray(q[k],np.float32) if k in q else np.full(len(m),np.nan,np.float32) for k in names],1) for m,_,q in parts]).astype(np.float16)
            tp=[]; tb=0
            for x,z in tf.items():
                o,n=z.result(); tb+=n
                if "TZ0" not in o and "TZL" not in o: continue
                d=o.get("TZ0") or o["TZL"]; k=K.km(la,lo,d["lat"],d["lon"]); m=np.flatnonzero(k<=100)
                if len(m): tp.append((m,x,tdfeats(o,la[m],lo[m])))
            tn=sorted({k for _,_,q in tp for k in q}); TA=np.concatenate([np.stack([np.asarray(q[k],np.float32) if k in q else np.full(len(m),np.nan,np.float32) for k in tn],1) for m,_,q in tp]).astype(np.float16) if tp else np.zeros((0,0),np.float16)
        np.savez_compressed(out,pt=np.concatenate([m for m,_,_ in parts]).astype(np.int32),ra=np.concatenate([np.full(len(m),i) for m,i,_ in parts]).astype(np.int16),A=A,names=names,la=la,lo=lo,ns=ns,clear_total=tot,live=live,tpt=np.concatenate([m for m,_,_ in tp]).astype(np.int32) if tp else np.zeros(0,int),tra=np.concatenate([[x]*len(m) for m,x,_ in tp]) if tp else np.zeros(0,"U3"),TA=TA,tnames=tn)
        print(f["id"],int(live.sum()),"radars",len(A),"rows",len(names),"cols, clear places",len(cla),"of",tot,"| airport radars",len(tp),"| MB %.0f + %.1f"%(byt/1e6,tb/1e6),"| s %.0f, processor %.0f"%(time.time()-t0,time.process_time()-c0),flush=True)
