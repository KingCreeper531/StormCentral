"""python3 score.py <set.json> <maps folder> <variants|all> [cuts 5,15] [--groups] [--ids B] ; ours has NOAA's base map wherever it says nothing."""
import sys,json,gzip,os; sys.path.insert(0,"code"); import numpy as np,noaa
KM=lambda a,b,A,B:12742*np.arcsin(np.sqrt(np.sin(np.radians(A-a)/2)**2+np.cos(np.radians(a))*np.cos(np.radians(A))*np.sin(np.radians(B-b)/2)**2))
RAD=json.load(open("data/radars.json")); RA=np.array([[r[2],r[3]] for r in RAD if os.path.exists(f"tab/{r[0][1:]}.bin")]); REL=json.load(open("data/relief.json")) if os.path.exists("data/relief.json") else {}
def moment(i,folder,names):
    t=json.load(gzip.open(f"truth/{i}.json.gz")); S=[s for s in t["stations"] if s["line"][t["back"]+10]!="?"]; la=np.array([s["lat"] for s in S]); lo=np.array([s["lon"] for s in S]); code=np.array([s["line"][t["back"]+10] for s in S]); wet=code!="."; c=f"cache/{i}.npz"
    if os.path.exists(c): z=np.load(c); b,h=z["b"],z["h"]
    else: b,h=(np.where((v:=noaa.at(noaa.read(f"raw/{i}/{k}.gz"),la,lo))<-90,-99.,v) for k in("base","hsr")); os.makedirs("cache",exist_ok=True); np.savez(c,b=b,h=h)
    V={"NOAA base":b,"NOAA lowest":h}; j=json.load(open(f"{folder}/{i}.json"))["V"]; o=np.fromfile(f"{folder}/{i}.st",np.uint8).reshape(-1,len(j)); assert len(o)==len(la)
    for n in names: v=noaa.lev(o[:,j.index(n)]); V[n]=np.where(np.isnan(v),b,v); 
    nd=np.full(len(S),1e9)
    for a,q in zip(la[wet],lo[wet]): nd=np.minimum(nd,KM(a,q,la,lo))
    rk=np.min([KM(a,q,la,lo) for a,q in RA],0)
    return dict(id=i,wet=wet,V=V,la=la,lo=lo,code=code,inten=np.array([s["inten"] for s in S]),clear=np.array([s["clear"] for s in S])==1,near=~wet&(nd<=40),rk=rk,own=np.isfinite(noaa.lev(o[:,0])),rel=np.array([REL.get(s["id"],0) for s in S]))
class Score:
    def __init__(s,R,case,B=1000):
        s.R=R; u=sorted(set(case)); r=np.random.default_rng(1); D=[np.arange(len(u))]+[r.integers(0,len(u),len(u)) for _ in range(B)]; s.w=np.array([np.bincount(d,minlength=len(u))[[u.index(c) for c in case]] for d in D],float); s.case=np.array(case); s.u=u
    def tab(s,n,cuts,mask=None):
        k=[np.ones(len(r["wet"]),bool) if mask is None else mask(r) for r in s.R]; wn=np.array([(r["wet"]&m).sum() for r,m in zip(s.R,k)],float); dn=np.array([(~r["wet"]&m).sum() for r,m in zip(s.R,k)]); ok=(wn>0)&(dn>0); wn=wn*ok
        see=np.array([[(r["V"][n][r["wet"]&m]>=c).sum() for c in cuts] for r,m in zip(s.R,k)],float)*ok[:,None]; fal=np.array([[(r["V"][n][~r["wet"]&m]>=c).mean() if o else 0 for c in cuts] for r,m,o in zip(s.R,k,ok)]); w=s.w*wn; N=np.maximum(w.sum(1),1e-9)[:,None]; return 100*(s.w@see)/N,100*(w@fal)/N,int(wn.sum())
    def share(s,n,cut,mask,above=True):
        a=np.array([((r["V"][n][mask(r)]>=cut)==above).sum() for r in s.R],float); b=np.array([mask(r).sum() for r in s.R],float); return 100*(s.w@a)/np.maximum(s.w@b,1e-9),int(b.sum())
ci=lambda x:"(%+.1f to %+.1f)%s"%(*np.percentile(x[1:],[2.5,97.5]),"*" if np.percentile(x[1:],2.5)>0 or np.percentile(x[1:],97.5)<0 else " ")
def report(R,case,names,cuts=(5,15),groups=True,out=print):
    S=Score(R,case); A=["NOAA base","NOAA lowest"]+names; out(f"{len(R)} moments, {len(S.u)} storms, {sum(r['wet'].sum() for r in R)} wet, {sum((~r['wet']).sum() for r in R)} dry reports. * = sure"); res={}
    for cut in cuts:
        C=np.arange(cut,61,.5); T={n:S.tab(n,C) for n in A}; sc={n:(T[n][0][:,0]+100-T[n][1][:,0])/2 for n in A}; out(f"\nFrom {cut} dBZ:   score   95% range     rain seen  dry empty")
        for n in A: out("  %-14s %5.1f  %5.1f-%5.1f   %6.1f   %6.1f"%(n,sc[n][0],*np.percentile(sc[n][1:],[2.5,97.5]),T[n][0][0,0],100-T[n][1][0,0]))
        for n in names:
            for r in A[:2]:
                q=np.minimum(T[n][1][:,0],T[r][1][:,0]); f=lambda m:np.array([np.interp(q[k],T[m][1][k,::-1],T[m][0][k,::-1]) for k in range(len(q))]); e=f(n)-f(r); d=sc[n]-sc[r]
                per=[]; 
                for c in S.u:
                    k=[i for i,x in enumerate(case) if x==c]; wn=np.array([R[i]["wet"].sum() for i in k],float)
                    if wn.sum()<5: continue
                    g=lambda m:(sum((R[i]["V"][m][R[i]["wet"]]>=cut).sum() for i in k)-sum(w*(R[i]["V"][m][~R[i]["wet"]]>=cut).mean() for i,w in zip(k,wn)))/wn.sum(); per.append(g(n)-g(r))
                out("  %-10s - %-11s as shown %+.1f %s | equal false echo %+.1f %s | better in %d, worse in %d storms"%(n,r,d[0],ci(d),e[0],ci(e),sum(x>1e-9 for x in per),sum(x<-1e-9 for x in per)))
        res[cut]=sc
        if groups:
            Q=[("snow seen",lambda r:r["code"]=="s",True),("light rain seen",lambda r:(r["code"]=="r")&(r["inten"]==1),True),("moderate, heavy rain seen",lambda r:(r["code"]=="r")&(r["inten"]>=2),True),("ice, mixed seen",lambda r:r["code"]=="z",True),("dry, clear sky: empty",lambda r:r["clear"]&~r["wet"],False),("dry, rain within 40 km: empty",lambda r:r["near"],False)]
            for nm,m,ab in Q:
                v={n:S.share(n,cut,m,ab) for n in A}; out("    %-32s%6d "%(nm,v[A[0]][1])+" ".join("%6.1f%s"%(v[n][0][0],"" if n in A[:2] else "".join("+" if np.percentile((v[n][0]-v[r][0])[1:],2.5)>0 else "-" if np.percentile((v[n][0]-v[r][0])[1:],97.5)<0 else "." for r in A[:2])) for n in A))
            for nm,m in [("West of 105 W",lambda r:r["lo"]<-105),("East of 105 W",lambda r:r["lo"]>=-105),("mountains (500 m and more)",lambda r:r["rel"]>=500),("0-50 km from a radar",lambda r:r["rk"]<50),("50-100 km",lambda r:(r["rk"]>=50)&(r["rk"]<100)),("100-150 km",lambda r:(r["rk"]>=100)&(r["rk"]<150)),("150-200 km",lambda r:(r["rk"]>=150)&(r["rk"]<200)),("past 200 km",lambda r:r["rk"]>=200)]:
                v={n:S.tab(n,[cut],m) for n in A}; z={n:(v[n][0][:,0]+100-v[n][1][:,0])/2 for n in A}
                if v[A[0]][2]: out("    score, %-25s%6d "%(nm,v[A[0]][2])+" ".join("%6.1f%s"%(z[n][0],"" if n in A[:2] else "".join("+" if np.percentile((z[n]-z[r])[1:],2.5)>0 else "-" if np.percentile((z[n]-z[r])[1:],97.5)<0 else "." for r in A[:2])) for n in A))
    out("    (after ours: + surely better, - surely worse, . not sure; first against the base map, then the lowest beam)"); return S,res
if __name__=="__main__":
    F=json.load(open(sys.argv[1]))["frames"]; d=sys.argv[2]; names=sys.argv[3].split(","); F=[f for f in F if os.path.exists(f"{d}/{f['id']}.st") and os.path.exists(f"truth/{f['id']}.json.gz")]; report([moment(f["id"],d,names) for f in F],[f["case"] for f in F],names,[float(c) for c in (sys.argv[4] if len(sys.argv)>4 else "5,15").split(",")],"--short" not in sys.argv)
