"""The roads for the weather along a drive, from Overture Maps (made from OpenStreetMap, ODbL): python3 build.py <empty folder>

Reads the newest release's road segments that touch the 48 states from AWS (some 10 GB), keeps motorways down to secondary
roads that cars may use, cuts them at junctions, fills in missing speeds with the middle one of like roads (same kind and
state, as many junctions around) and leaves flat arrays in ./flat for pack.mjs. About 7 minutes on 4 cores; 3 GB of disk.
Needs pyarrow, numpy, shapely and pyshp. State outlines, on land and with their waters: Census Bureau.
"""
import glob,json,os,pickle,re,subprocess,sys,time,urllib.request,resource,collections as C
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool
import numpy as np,pyarrow as pa,pyarrow.compute as pc,pyarrow.fs as fs,pyarrow.parquet as pq,shapefile,shapely
from shapely.geometry import shape
HOST="https://overturemaps-us-west-2.s3.amazonaws.com/"
def FS(): return fs.S3FileSystem(anonymous=True,region="us-west-2",**({"proxy_options":os.environ["HTTPS_PROXY"]} if os.environ.get("HTTPS_PROXY") else {}),**({"tls_ca_file_path":os.environ["SSL_CERT_FILE"]} if os.environ.get("SSL_CERT_FILE") else {}))
def listed(q): return urllib.request.urlopen(HOST+"?list-type=2&max-keys=1000&"+q,timeout=60).read().decode()
def index():
    release=sorted(set(re.findall(r"release/([^/<]+)/",listed("prefix=release/&delimiter=/"))))[-1]
    os.makedirs("flat",exist_ok=True);json.dump({"release":release},open("flat/release.json","w"));print("release",release)
    keys=re.findall("<Key>([^<]*parquet)<",listed(f"prefix=release/{release}/theme=transportation/type=segment/"));assert len(keys)>50
    B="overturemaps-us-west-2/";F=FS();t=time.time()
    def m(k):
        p=pq.ParquetFile(F.open_input_file(B+k));md=p.metadata;out=[]
        idx={md.schema.column(i).path:i for i in range(md.num_columns)}
        for g in range(md.num_row_groups):
            rg=md.row_group(g);st=lambda c:rg.column(idx[c]).statistics
            a=[st("bbox.xmin").min,st("bbox.ymin").min,st("bbox.xmax").max,st("bbox.ymax").max]
            by={}
            for i in range(md.num_columns):
                c=rg.column(i);r=c.path_in_schema.split(".")[0];by[r]=by.get(r,0)+c.total_compressed_size
            out.append((k,g,a,rg.num_rows,by))
        return out
    with ThreadPoolExecutor(16) as e: r=[x for y in e.map(m,keys) for x in y]
    us=[x for x in r if x[2][0]<-66.8 and x[2][2]>-125 and x[2][1]<49.5 and x[2][3]>24.3]
    pickle.dump(us,open("rg.pkl","wb"));tot={}
    for x in us:
        for k,v in x[4].items(): tot[k]=tot.get(k,0)+v
    print(len(r),len(us),sum(x[3] for x in us),{k:round(v/1e6) for k,v in tot.items()},time.time()-t)

def get():
    us=pickle.load(open("rg.pkl","rb"));by={}
    for k,g,*_ in us: by.setdefault(k,[]).append(g)
    B="overturemaps-us-west-2/";os.makedirs("raw",exist_ok=True)
    C=["id","class","subclass","connectors","road_flags","access_restrictions","speed_limits","routes","geometry","prohibited_transitions","bbox"]
    W=pa.array(["motorway","trunk","primary","secondary","tertiary"])
    chunks=[(k,gs[i:i+16]) for k,gs in by.items() for i in range(0,len(gs),16)]
    F=FS();t=time.time();n=[0,0]
    def one(j):
        k,gs=j;o=f"raw/{k[-40:].split('-')[0]}_{os.path.basename(k)[:10]}_{gs[0]}.arrow"
        if os.path.exists(o): n[0]+=1;return
        for a in range(4):
            try:
                p=pq.ParquetFile(F.open_input_file(B+k),pre_buffer=True);ts=[]
                for g in gs:
                    x=p.read_row_group(g,columns=C,use_threads=False);ts.append(x.filter(pc.is_in(x["class"],W)))
                x=pa.concat_tables(ts);break
            except Exception as e:
                if a==3: raise
                time.sleep(2)
        with pa.OSFile(o+".t","wb") as f, pa.ipc.new_file(f,x.schema,options=pa.ipc.IpcWriteOptions(compression="zstd")) as w: w.write_table(x)
        os.rename(o+".t",o);n[0]+=1;n[1]+=len(x)
        if n[0]%20==0: print(n,len(chunks),round(time.time()-t),flush=True)
    with ThreadPoolExecutor(8) as e: list(e.map(one,chunks))
    print("done",n,round(time.time()-t),resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1e6)

CL={"motorway":0,"trunk":1,"primary":2,"secondary":3,"tertiary":4}
CAR={"motor_vehicle","car","vehicle"}
def h64(s): return int(s.replace("-","")[:16],16)
def lens(c):
    la=np.radians(c[:,1]);dx=np.diff(np.radians(c[:,0]))*np.cos((la[1:]+la[:-1])/2);return 6371008.8*np.hypot(dx,np.diff(la))
def cover(b): return 1.0 if not b else b[1]-b[0]
def works(r): return any("is_under_construction" in x["values"] for x in r["road_flags"] or [])
def trucks(r): return any("hgv" in ((a["when"] or {}).get("mode") or ()) and a["access_type"]=="designated" for a in r["access_restrictions"] or [])
def turnlane(r):
    """Whether a "denied" without any reason is only the lane in the middle for turning left, which the map data puts down
    to the whole road: US 50, CA 99 and US 69 were cut by that. So it is on a highway for both directions with a number,
    speed limits or trucks. Not on one of two carriageways: that's how the Key Bridge is marked, and lanes for one half of the day."""
    return r["class"] in("trunk","primary") and not works(r) and ref(r) is not None and (trucks(r) or bool(r["speed_limits"])) and not any(a["access_type"]=="denied" and (a["when"] or {}).get("heading") for a in r["access_restrictions"])
def rules(r):
    f=b=True;season="";ov=False;lane=None
    for a in r["access_restrictions"] or []:
        w=a["when"] or {};m=w.get("mode")
        if a["access_type"]=="denied" and not any(w.values()):
            if lane is None: lane=turnlane(r)
            if lane: continue
        car=m is None or bool(CAR&set(m))
        if not car or w.get("vehicle") or cover(a["between"])<.3: continue
        h=w.get("heading")
        if a["access_type"]=="denied":
            if w.get("using") or w.get("recognized"): continue
            if w.get("during"):
                if h is None: season=w["during"]
                continue
            if h!="backward": f=False
            if h!="forward": b=False
        elif a["access_type"] in("allowed","designated") and m and not w.get("using") and not w.get("recognized") and not w.get("during"):
            ov=True
    return f,b,season,ov
def speed(r):
    s=[0.,0.];n=[0.,0.]
    for x in r["speed_limits"] or []:
        w=x["when"] or {};v=x["max_speed"]
        if not v or w.get("vehicle") or w.get("during") or w.get("using") or (w.get("mode") and not CAR&set(w["mode"])): continue
        k=v["value"]*(1.609344 if v["unit"]=="mph" else 1);c=cover(x["between"]);h=w.get("heading")
        for d,o in((0,"backward"),(1,"forward")):
            if h!=o: s[d]+=c/k;n[d]+=c
    return [n[d]/s[d] if n[d]>.3 else 0. for d in(0,1)]
SKIP=("Historic","Business","Scenic","auto_trail","NHS","ADHS","NHT","bicycle","BYPASSX")
def ref(r):
    best=None
    for x in r["routes"] or []:
        n=x["network"] or "";q=x["ref"]
        if not q or not n.startswith("US:") or any(k in n for k in SKIP): continue
        p=n.split(":");rank=0 if p[1]=="I" and len(p)==2 else 1 if p[1]=="US" else 2 if len(p)==2 else 3 if len(p)==3 and p[2] in("FM","RM","Loop","Spur","primary","secondary") else 4
        k=(rank,len(q),(p[1]+" "+q))
        if best is None or k<best: best=k
    return best
def load(f): return pa.ipc.open_file(f).read_all()
def p1(f):
    t=load(f);t=t.filter(pc.is_in(t["class"],pa.array(["motorway","trunk","primary","secondary","tertiary"][:N])))
    x=pc.list_flatten(t["connectors"]).combine_chunks();ids=x.field("connector_id").to_pylist()
    ends=pc.list_value_length(t["connectors"]).to_numpy()
    return np.fromiter((h64(i) for i in ids),np.uint64,len(ids)),(len(t),)
def p2(f):
    sh=np.load("shared.npy",mmap_mode="r")
    t=load(f);t=t.filter(pc.is_in(t["class"],pa.array(["motorway","trunk","primary","secondary","tertiary"][:N])))
    A=[];G=[];rf=[];ss=[]
    for r in t.to_pylist():
        cl=CL[r["class"]];fw,bw,season,ov=rules(r)
        if ov and not(fw or bw): fw=bw=True
        if not(fw or bw): continue
        if any("is_abandoned" in x["values"] for x in r["road_flags"] or []): continue
        g=r["geometry"]
        c=np.frombuffer(g,"<f8",offset=9).reshape(-1,2) if g[0]==1 and g[1]==2 else None
        if c is None: continue
        L=lens(c);cum=np.concatenate([[0],np.cumsum(L)]);tot=cum[-1]
        if tot<=0: continue
        cs=r["connectors"];hs=np.array([h64(x["connector_id"]) for x in cs],np.uint64);at=np.array([x["at"] for x in cs])*tot
        i=np.searchsorted(sh,hs);keep=(i<len(sh))&(sh[np.minimum(i,len(sh)-1)]==hs);keep[0]=keep[-1]=True
        ks=np.nonzero(keep)[0];v=speed(r);rr=ref(r);link=r["subclass"]=="link"
        # Under construction is what the data says of a road that isn't there yet and of I 35 while it gets a new lane.
        # Trucks are only sent over what's there; of the rest `opened` decides.
        doubt=0 if not works(r) or (rr and trucks(r)) else 2 if link else 1 if rr else 3
        if doubt==3: continue
        for a,b in zip(ks[:-1],ks[1:]):
            l=at[b]-at[a]
            if l<=0 or hs[a]==hs[b]: 
                if hs[a]==hs[b] : continue
                l=max(l,.1)
            m=(cum>at[a]+.01)&(cum<at[b]-.01)
            P=lambda d:[np.interp(d,cum,c[:,0]),np.interp(d,cum,c[:,1])]
            q=np.vstack([P(at[a]),c[m],P(at[b])])
            A.append((hs[a],hs[b],l,cl,link,v[0] if fw else -1,v[1] if bw else -1,b-a,rr[0] if rr else 9,doubt));G.append(q.astype(np.float32));rf.append(rr[2] if rr else "");ss.append(season)
    if not A: return
    D=np.array(A,dtype=[("a","u8"),("b","u8"),("l","f4"),("cl","u1"),("link","u1"),("vf","f4"),("vb","f4"),("j","u2"),("rk","u1"),("q","u1")])
    o="ext/"+os.path.basename(f)[:-6];np.save(o+".npy",D);np.save(o+".n.npy",np.array([len(g) for g in G],np.uint32));np.save(o+".g.npy",np.concatenate(G));pickle.dump((rf,ss),open(o+".pkl","wb"))
    return len(A)
N=4
def extract():
    os.makedirs("ext",exist_ok=True);[os.remove("ext/"+x) for x in os.listdir("ext")]
    t0=time.time();fs_=sorted(glob.glob("raw/*.arrow"))
    with Pool(4) as p:
        R=p.map(p1,fs_,chunksize=1);al=np.concatenate([r[0] for r in R]);u,n=np.unique(al,return_counts=True);np.save("shared.npy",u[n>1]);print("segments",sum(r[1][0] for r in R),"connectors",len(u),"shared",(n>1).sum(),round(time.time()-t0),flush=True)
        k=p.map(p2,fs_,chunksize=1)
    print("edges",sum(x or 0 for x in k),round(time.time()-t0))

def join():
    urllib.request.urlretrieve('https://www2.census.gov/geo/tiger/GENZ2025/shp/cb_2025_us_state_5m.zip','nation.zip');subprocess.run(['unzip','-qo','nation.zip','-d','nat'],check=True)
    # The states with their waters: by the coast alone every bridge that goes more than 3 km from land was left out, and with it the road to Key West.
    urllib.request.urlretrieve('https://www2.census.gov/geo/tiger/TIGER2025/STATE/tl_2025_us_state.zip','waters.zip');subprocess.run(['unzip','-qo','waters.zip','-d','nat'],check=True)
    t0=time.time()
    D=[];N=[];G=[];rf=[];ss=[]
    for f in sorted(glob.glob("ext/*.npy")):
        if f.count(".")>1: continue
        b=f[:-4];D.append(np.load(f));N.append(np.load(b+".n.npy"));G.append(np.load(b+".g.npy"));r,s=pickle.load(open(b+".pkl","rb"));rf+=r;ss+=s
    D=np.concatenate(D);N=np.concatenate(N);G=np.concatenate(G);rf=np.array(rf,object);ss=np.array(ss,object);off=np.concatenate([[0],np.cumsum(N.astype(np.int64))])
    print("pieces",len(D),round(time.time()-t0))
    S=shapefile.Reader("nat/cb_2025_us_state_5m");st=[(r["STUSPS"],shape(s.__geo_interface__)) for r,s in zip(S.records(),S.shapes()) if r["STUSPS"] not in("AK","HI","PR","VI","GU","MP","AS")]
    W=shapefile.Reader("nat/tl_2025_us_state");water={r["STUSPS"]:shapely.simplify(shape(s.__geo_interface__),.0005) for r,s in zip(W.records(),W.shapes())}
    print(len(st),"states with DC")
    us=shapely.union_all([shapely.union_all([g for _,g in st]).buffer(.03)]+[water[n] for n,_ in st]);shapely.prepare(us)
    mid=G[(off[:-1]+off[1:])//2];ok=shapely.contains_xy(us,mid[:,0].astype(float),mid[:,1].astype(float))
    state=np.full(len(D),255,np.uint8)
    for k,(n,g) in enumerate(st): 
        g=shapely.union_all([g.buffer(.02),water[n]]);shapely.prepare(g);x0,y0,x1,y1=g.bounds;i=np.nonzero(ok&(state==255)&(mid[:,0]>=x0)&(mid[:,0]<=x1)&(mid[:,1]>=y0)&(mid[:,1]<=y1))[0];state[i[shapely.contains_xy(g,mid[i,0].astype(float),mid[i,1].astype(float))]]=k
    np.savez("all.npz",D=D,N=N,G=G,ok=ok,state=state);pickle.dump((rf,ss,[n for n,_ in st]),open("all.pkl","wb"))
    for c in range(5):
        m=ok&(D["cl"]==c)&(D["link"]==0);tw=(D["vf"]>=0)&(D["vb"]>=0)
        if m.any(): print("class",c,"km of carriageway",round(D["l"][m].sum()/1e3),"two-way share",round((D["l"]*(m&tw)).sum()/D["l"][m].sum(),2),"with speed",round((D["l"]*(m&((D["vf"]>0)|(D["vb"]>0)))).sum()/D["l"][m].sum(),2),"with ref",round((D["l"]*(m&(rf!=""))).sum()/D["l"][m].sum(),2))
    print("seasonal",C.Counter(ss[ok&(ss!="")]).most_common(12))
    print("inside",ok.sum(),round(time.time()-t0))

def groups(a,b,n):
    """Which edges hang together: a number for each."""
    p=np.arange(n)
    def top(x):
        while p[x]!=x: p[x]=p[p[x]];x=p[x]
        return x
    for x,y in zip(a,b): p[top(x)]=top(y)
    return np.array([top(x) for x in a])
def opened(D,rf):
    """Which roads under construction are driven on all the same: a stretch of a numbered road that joins two ends of the
    same road, which would stop dead without it, and then ramps between roads that are open."""
    u,ab=np.unique(np.concatenate([D["a"],D["b"]]),return_inverse=True);a,b=ab[:len(D)],ab[len(D):];n=len(u);on=D["q"]==0
    side=lambda m,x:np.bincount(x[m],minlength=n)
    go,come=side(on&(D["vf"]>=0),a)+side(on&(D["vb"]>=0),b),side(on&(D["vf"]>=0),b)+side(on&(D["vb"]>=0),a)
    stops=((go==0)!=(come==0))|(side(on,a)+side(on,b)==1);ends=C.defaultdict(set)
    for k in np.nonzero(on&(D["link"]==0)&(rf!="")&(stops[a]|stops[b]))[0]:
        for x in(a[k],b[k]):
            if stops[x]: ends[x].add(rf[k])
    i=np.nonzero(D["q"]==1)[0];by=C.defaultdict(list)
    for r in set(rf[i]):
        j=i[rf[i]==r]
        for g,k in zip(groups(a[j],b[j],n),j): by[r,g].append(k)
    for(r,_),j in by.items():
        if len({x for k in j for x in(a[k],b[k]) if r in ends.get(x,())})>1: on[j]=True;x=j[0];print("open under construction:",r,round(D["l"][j].sum()/1000,1),"km")
    i=np.nonzero(D["q"]==2)[0];has=(side(on,a)+side(on,b))>0;by=C.defaultdict(list)
    for g,k in zip(groups(a[i],b[i],n),i): by[g].append(k)
    for j in by.values():
        if len({x for k in j for x in(a[k],b[k]) if has[x]})>1: on[j]=True
    print("under construction, open:",(on&(D["q"]>0)).sum(),"of",(D["q"]>0).sum(),"pieces");return on
def flat():
    z=np.load("all.npz");D=z["D"];ok=z["ok"];N=z["N"];G=z["G"];S=z["state"];rf,ss,names=pickle.load(open("all.pkl","rb"))
    off=np.concatenate([[0],np.cumsum(N.astype(np.int64))])
    i=np.nonzero(ok)[0];i=i[opened(D[i],rf[i])];D=D[i];S=S[i];rf=rf[i];ss=ss[i]
    km=D["l"]/1000;dens=np.zeros(len(D))
    # junctions per km, smoothed along ~pieces of the same spot: grid cell of 0.02 deg
    mid=G[(off[i]+off[i+1])//2];cell=(np.floor((mid[:,1]-20)/.02)*4000+np.floor((mid[:,0]+130)/.02)).astype(np.int64)
    u,inv=np.unique(cell,return_inverse=True);dens=(np.bincount(inv,D["j"])/np.maximum(np.bincount(inv,km),.3))[inv]
    b=np.digitize(dens,[3,6,10,15]);v=np.maximum(D["vf"],D["vb"]);v=np.where(v>0,v,0);has=(v>15)&(v<140)
    def wm(x,w): o=np.argsort(x);c=np.cumsum(w[o]);return float(x[o][np.searchsorted(c,c[-1]/2)])
    T={}
    for c in range(4):
      for l in (0,1):
        for k in range(5):
          m=has&(D["cl"]==c)&(D["link"]==l)&(b==k)
          if m.sum()>50: T[c,l,k]=wm(v[m],km[m])
          if l==0 and m.sum()>50: print("class",c,"density",k,"median mph",round(T[c,l,k]/1.609),"km known",round(km[m].sum()),"km unknown",round(km[~has&(D["cl"]==c)&(D["link"]==l)&(b==k)].sum()))
    fill=np.zeros(len(D),"f4")
    for key in {(int(c),int(l),int(k)) for c,l,k in zip(D["cl"][::50],D["link"][::50],b[::50])}|set(T):
      c,l,k=key;m=(D["cl"]==c)&(D["link"]==l)&(b==k);d=T.get(key,T.get((c,0,k),60)*(.6 if l else 1));fill[m]=d
      if not l:
        for s in range(len(names)):
          q=m&(S==s);h=q&has
          if km[h].sum()>60: fill[q]=wm(v[h],km[h])
    fill[fill==0]=50
    vf=np.where(D["vf"]<0,0,np.where((D["vf"]>15)&(D["vf"]<140),D["vf"],np.where(D["vb"]>15,np.minimum(D["vb"],140),fill)));vb=np.where(D["vb"]<0,0,np.where((D["vb"]>15)&(D["vb"]<140),D["vb"],np.where(D["vf"]>15,np.minimum(D["vf"],140),fill)))
    u,ab=np.unique(np.concatenate([D["a"],D["b"]]),return_inverse=True);a,bb=ab[:len(D)],ab[len(D):]
    lst,ri=np.unique(rf.astype(str),return_inverse=True)
    def shut(s):
      import re
      m=re.match(r"^([A-Z][a-z]{2})(?: \d+)?\s*-\s*([A-Z][a-z]{2})(?: \d+)?$",s);M="Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
      return 1 if m and m[1] in M and m[2] in M else 0
    sh=np.array([shut(s) if s else 0 for s in ss],"u1")
    P=[off[i],N[i]];oo=np.concatenate([[0],np.cumsum(N[i].astype(np.int64))]);idx=np.repeat(off[i]-oo[:-1],N[i])+np.arange(oo[-1])
    def w(n,x,t): np.asarray(x,t).tofile("flat/"+n)
    import os;os.makedirs("flat",exist_ok=True)
    w("a",a,"i4");w("b",bb,"i4");w("l",D["l"],"f4");w("cl",D["cl"],"u1");w("link",D["link"],"u1");w("vf",vf,"f4");w("vb",vb,"f4");w("j",D["j"],"u2");w("ref",ri,"i4");w("rk",D["rk"],"u1");w("shut",sh,"u1");w("st",S,"u1");w("den",np.minimum(dens,255),"u1");w("goff",oo,"i4");w("g",G[idx],"f4");w("known",has,"u1")
    json.dump({"refs":lst.tolist(),"n":len(u),"m":len(D),"states":names},open("flat/meta.json","w"));print(len(u),len(D),"seasonal pieces",sh.sum(),round(km[sh==1].sum()),"km",C.Counter(rf[sh==1]).most_common(12))

if __name__=="__main__":
    me=os.path.abspath(__file__);os.chdir(sys.argv[1]);steps=[f.__name__ for f in (index,get,extract,join,flat)]
    # Each in a process of its own: what reads from AWS leaves threads behind, and forking beside those hangs.
    if len(sys.argv)>2: globals()[sys.argv[2]]()
    else:
        for step in steps: print("==",step,flush=True);subprocess.run([sys.executable,me,".",step],check=True)
