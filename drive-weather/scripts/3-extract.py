import glob,pyarrow as pa,pyarrow.compute as pc,numpy as np,os,sys,time,pickle,json,collections as C
from multiprocessing import Pool
CL={"motorway":0,"trunk":1,"primary":2,"secondary":3,"tertiary":4}
CAR={"motor_vehicle","car","vehicle"}
def h64(s): return int(s.replace("-","")[:16],16)
def lens(c):
    la=np.radians(c[:,1]);dx=np.diff(np.radians(c[:,0]))*np.cos((la[1:]+la[:-1])/2);return 6371008.8*np.hypot(dx,np.diff(la))
def cover(b): return 1.0 if not b else b[1]-b[0]
def rules(r):
    f=b=True;season="";ov=False
    for a in r["access_restrictions"] or []:
        w=a["when"] or {};m=w.get("mode");car=m is None or bool(CAR&set(m))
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
        if any("is_under_construction" in x["values"] or "is_abandoned" in x["values"] for x in r["road_flags"] or []): continue
        g=r["geometry"]
        c=np.frombuffer(g,"<f8",offset=9).reshape(-1,2) if g[0]==1 and g[1]==2 else None
        if c is None: continue
        L=lens(c);cum=np.concatenate([[0],np.cumsum(L)]);tot=cum[-1]
        if tot<=0: continue
        cs=r["connectors"];hs=np.array([h64(x["connector_id"]) for x in cs],np.uint64);at=np.array([x["at"] for x in cs])*tot
        i=np.searchsorted(sh,hs);keep=(i<len(sh))&(sh[np.minimum(i,len(sh)-1)]==hs);keep[0]=keep[-1]=True
        ks=np.nonzero(keep)[0];v=speed(r);rr=ref(r);link=r["subclass"]=="link"
        for a,b in zip(ks[:-1],ks[1:]):
            l=at[b]-at[a]
            if l<=0 or hs[a]==hs[b]: 
                if hs[a]==hs[b] : continue
                l=max(l,.1)
            m=(cum>at[a]+.01)&(cum<at[b]-.01)
            P=lambda d:[np.interp(d,cum,c[:,0]),np.interp(d,cum,c[:,1])]
            q=np.vstack([P(at[a]),c[m],P(at[b])])
            A.append((hs[a],hs[b],l,cl,link,v[0] if fw else -1,v[1] if bw else -1,b-a,rr[0] if rr else 9));G.append(q.astype(np.float32));rf.append(rr[2] if rr else "");ss.append(season)
    if not A: return
    D=np.array(A,dtype=[("a","u8"),("b","u8"),("l","f4"),("cl","u1"),("link","u1"),("vf","f4"),("vb","f4"),("j","u2"),("rk","u1")])
    o="ext/"+os.path.basename(f)[:-6];np.save(o+".npy",D);np.save(o+".n.npy",np.array([len(g) for g in G],np.uint32));np.save(o+".g.npy",np.concatenate(G));pickle.dump((rf,ss),open(o+".pkl","wb"))
    return len(A)
N=int(sys.argv[1]) if len(sys.argv)>1 else 4
if __name__=="__main__":
    os.makedirs("ext",exist_ok=True);[os.remove("ext/"+x) for x in os.listdir("ext")]
    t0=time.time();fs_=sorted(glob.glob("raw/*.arrow"))
    with Pool(4) as p:
        R=p.map(p1,fs_,chunksize=1);al=np.concatenate([r[0] for r in R]);u,n=np.unique(al,return_counts=True);np.save("shared.npy",u[n>1]);print("segments",sum(r[1][0] for r in R),"connectors",len(u),"shared",(n>1).sum(),round(time.time()-t0),flush=True)
        k=p.map(p2,fs_,chunksize=1)
    print("edges",sum(x or 0 for x in k),round(time.time()-t0))
