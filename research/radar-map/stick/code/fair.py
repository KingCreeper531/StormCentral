"""Is the stick fair? Chance maps, a stand-in for a perfect map, spoiled maps, and attempts to cheat. Everything is done to NOAA's own map, so our map plays no part here."""
import sys,os,json,datetime as dt,numpy as np
import stick as S
from stick import *
def old_noaa(f,mins):
    """NOAA's map that many minutes older (kept in tmp/old)"""
    from noaa import ls,get,MR,P,ftime
    d=R+"/tmp/old/"; os.makedirs(d,exist_ok=True); p=f"{d}{f['id']}.{mins}.grib2.gz"
    if not os.path.exists(p):
        t0=dt.datetime.strptime(json.load(open(R+"/maps/noaa/index.json"))[f["id"]]["base"]["time"],"%Y-%m-%dT%H:%M:%SZ")-dt.timedelta(minutes=mins); c=[x for t in {t0-dt.timedelta(minutes=5),t0+dt.timedelta(minutes=5)} for x in ls(MR,f"CONUS/{P['base']}/{t:%Y%m%d}/MRMS_{P['base']}_{t:%Y%m%d-%H}")]
        k=min(c,key=lambda x:abs((ftime(x[0])-t0).total_seconds())); assert abs((ftime(k[0])-t0).total_seconds())<=120,(k,t0); b=get(MR+"/"+k[0]); open(p+".part","wb").write(b); os.replace(p+".part",p)
    v,o=read_grib(p); return Grid(v,o["lat1"],o["lon1"],o["di"],o["dj"],0)
def main():
    F=[f for f in frames("practice") if os.path.exists(f"{R}/maps/noaa/{f['id']}.base.grib2.gz")]; T=Table(F); rng=np.random.default_rng(7); base=[load("noaa:base",f) for f in F]; L=[truth(f) for f in F]; ref=[None]; rows={}
    print(len(F),"moments,",int(T.wet.sum()),"wet and",int((~T.wet).sum()),"dry station reports; the map shows something = 5 dBZ. Differences are to NOAA's map as it is, in brackets the 95% range.")
    def q(x): return "%+5.1f (%+.1f to %+.1f)%s"%(x[0],*ci(x),"*" if sure(x)!=" " else " ")
    def line(n,lv,quiet=False):
        v=dbz(np.concatenate(lv)); c=curve(T,v); h,d=at5(c,5); r=(h+d)/2; e=curve(T,v,T.edge); er=sum(at5(e,5))/2
        if ref[0] is None: ref[0]=(c,r,er)
        c0,r0,e0=ref[0]; x,y=even(c,c0,5); rows[n]=[round(float(z),2) for z in(r[0],r[0]-r0[0],x[0]-y[0],er[0]-e0[0])]
        if not quiet: print(f"{n:50s} RIGHT {r[0]:5.1f} {q(r-r0)} | rain at equal false echo {q(x-y)} | at rain edges {q(er-e0)} | seen {h[0]:4.0f} dry right {d[0]:5.1f}",flush=True)
        return rows[n]
    at=lambda fn:[fn(g,t) for g,t in zip(base,L)]; plain=at(lambda g,t:g.at(t["lat"],t["lon"])); full=np.concatenate(plain)
    line("NOAA's map as it is",plain)
    print("\nPURE CHANCE (RIGHT should be 50)")
    line("empty map",[np.zeros(len(full),np.uint8)]); line("echo everywhere",[np.full(len(full),100,np.uint8)]); throw=lambda:np.concatenate([(rng.random(len(x))<(dbz(x)>=5).mean())*np.uint8(106) for x in plain]).astype(np.uint8)
    line("dice, as much echo as NOAA has",[throw()]); n=len(F); order=[next(j for k in range(1,n) for j in [(i+k*7)%n] if F[j]["case"]!=F[i]["case"]) for i in range(n)]; line("a real map, but of another storm",[base[order[i]].at(L[i]["lat"],L[i]["lon"]) for i in range(n)])
    w=np.bincount(T.frame[T.wet],minlength=n)/T.wet.sum(); nd=np.bincount(T.frame[~T.wet],minlength=n); nw=np.bincount(T.frame[T.wet],minlength=n); r=[]
    for _ in range(500): s=throw()>1; r.append(50*(s&T.wet).sum()/T.wet.sum()+50*(w*np.bincount(T.frame[~s&~T.wet],minlength=n)/nd).sum())
    print("  500 more throws of the dice: middle %.2f, 95%% of them between %.2f and %.2f"%(np.mean(r),*np.percentile(r,[2.5,97.5])))
    print("\nAS GOOD AS IT CAN GET: another rain sensor nearby used as the 'map'")
    for lo,hi in((0,8),(8,15),(15,25)):
        W=np.zeros(len(T.wet),bool); M=W.copy(); o=0
        for t in L:
            for i in range(len(t["wet"])):
                d=km(t["lat"][i],t["lon"][i],t["lat"],t["lon"]); d[i]=1e9; c=np.where((d>=lo)&(d<hi))[0]
                if len(c): j=c[np.argmin(d[c])]; M[o+i]=True; W[o+i]=t["wet"][j]
            o+=len(t["wet"])
        a=at5(curve(T,np.where(W,30.,-99.),M),5); b=at5(curve(T,dbz(full),M),5); print(f"  sensor {lo} to {hi} km away: RIGHT {(a[0][0]+a[1][0])/2:.1f}, NOAA's map at the same stations ({int((M&T.wet).sum())} wet): {(b[0][0]+b[1][0])/2:.1f}",flush=True)
    print("\nSPOILED ON PURPOSE (all numbers should go down, more with more damage)")
    for k in(5,10,20,40,80,160):
        r=[line(f"moved {k} km {a}",[g.at(t["lat"]+k/111.2*np.cos(q_),t["lon"]+k/111.2*np.sin(q_)/np.cos(np.radians(t["lat"]))) for g,t in zip(base,L)],True) for a,q_ in(("NE",np.pi/4),("SE",3*np.pi/4),("SW",5*np.pi/4),("NW",7*np.pi/4))]
        m=np.mean(r,axis=0); print(f"moved {k} km, middle of 4 directions".ljust(50),f"RIGHT {m[0]:5.1f} {m[1]:+5.1f} | rain at equal false echo {m[2]:+5.1f} | at rain edges {m[3]:+5.1f} | equal false echo NE, SE, SW, NW: "+", ".join("%+.1f"%x[2] for x in r),flush=True)
    for m in(10,20,40,60): line(f"{m} minutes older",[old_noaa(f,m).at(t["lat"],t["lon"]) for f,t in zip(F,L)])
    def blocks(g,t,share_,fill):
        h=rng.random((400,800))<share_; j=((55-t["lat"])*10).astype(int); i=((t["lon"]+130)*10).astype(int); v=g.at(t["lat"],t["lon"]).copy(); v[h[j,i]]=fill; return v
    for s in(.03,.1,.25,.5): line(f"{int(100*s)}% of the map wiped, in 10 km blocks",at(lambda g,t:blocks(g,t,s,0)))
    for s in(.01,.03,.1,.25): line(f"false echo on {int(100*s)}% of the map",at(lambda g,t:blocks(g,t,s,110)))
    line("nothing past 100 km from a radar",at(lambda g,t:np.where(t["radar_km"]>100,0,g.at(t["lat"],t["lon"]))))
    print("\nTRYING TO CHEAT (must not pay at equal false echo)")
    for d in(-10,-5,5,10): line(f"everything {d:+d} dB",at(lambda g,t:(lambda v:np.where((v>1)&(v<255),np.clip(v.astype(int)+2*d,2,254),v).astype(np.uint8))(g.at(t["lat"],t["lon"]))))
    for k in(1.2,2.5,5,10,20): v=values("noaa:base",F,k); line(f"rain painted {k} km bigger",[S.lev(dbzs(v[f["id"]][0])) for f in F])
    json.dump(rows,open(R+"/fair.json","w"),indent=0)
