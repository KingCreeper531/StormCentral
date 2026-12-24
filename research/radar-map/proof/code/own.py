"""My own scorer, written apart from stick.py: own reader (eccodes), own cell picking, own sums, own draws.
height/venv/bin/python own.py <stick folder> <set> <truth: line|one|bucket> name=path{frame} ...   (NOAA's base and hsr always in)
line = the stick's reports (sensor began/ended), one = one-minute archive, sensor type, bucket = one-minute archive, 0.01 inch and more fell in minutes 3 to 20 after."""
import sys,os,json,gzip,tempfile,datetime as dt,numpy as np,eccodes as ec
B=os.path.normpath(os.path.dirname(os.path.abspath(__file__))+"/../.."); S,which,truth=sys.argv[1:4]; my=dict(a.split("=",1) for a in sys.argv[4:]); LAG=int(os.environ.get("LAG","10")); CUT=float(os.environ.get("CUT","5")); QUIET=os.environ.get("QUIET")
F=[f for f in json.load(open(f"{B}/{S}/frames.json"))["frames"] if f["set"]==which]
def grib(p,la,lo):
    c=p+".own.npz"; h=None
    with tempfile.TemporaryFile() as t:
        t.write(gzip.open(p).read()); t.seek(0); h=ec.codes_grib_new_from_file(t); v=ec.codes_get_values(h); nx,ny=ec.codes_get(h,"Ni"),ec.codes_get(h,"Nj"); a0=ec.codes_get(h,"latitudeOfFirstGridPointInDegrees"); o0=ec.codes_get(h,"longitudeOfFirstGridPointInDegrees"); a1=ec.codes_get(h,"latitudeOfLastGridPointInDegrees"); o1=ec.codes_get(h,"longitudeOfLastGridPointInDegrees"); ec.codes_release(h)
    v=v.reshape(ny,nx); o0=o0-360 if o0>180 else o0; o1=o1-360 if o1>180 else o1; j=np.rint((a0-la)/((a0-a1)/(ny-1))).astype(int); i=np.rint((lo-o0)/((o1-o0)/(nx-1))).astype(int); return v[j,i]
def ours(p,la,lo):
    z=np.load(p); v=z["v"]; j=np.rint((float(z["lat0"])-la)/float(z["dlat"])).astype(int); i=np.rint((lo-float(z["lon0"]))/float(z["dlon"])).astype(int); ok=(j>=0)&(i>=0)&(j<v.shape[0])&(i<v.shape[1]); x=np.full(la.shape,255); x[ok]=v[j[ok],i[ok]]; return np.where((x<2)|(x==255),-99.,-32+(x-2)/2)
def even_out(p,la,lo,n):
    """ours, but where it shows something, the strength is the mean over n cells to each side (n=2: about 1 km, n=4: about 2 km)"""
    o=ours(p,la,lo); z=np.load(p); v=z["v"]; j=np.rint((float(z["lat0"])-la)/float(z["dlat"])).astype(int); i=np.rint((lo-float(z["lon0"]))/float(z["dlon"])).astype(int); s=np.zeros(la.size); c=np.zeros(la.size)
    for y in range(-n,n+1):
        for x in range(-n,n+1): u=v[np.clip(j+y,0,v.shape[0]-1),np.clip(i+x,0,v.shape[1]-1)].astype(float); ok=u!=255; s+=np.where(ok&(u>=2),10**((-32+(u-2)/2)/10),0); c+=ok
    m=10*np.log10(np.maximum(s,1e-9)/np.maximum(c,1)); return np.where(o>=5,np.maximum(m,5),o)
rows=[]; used=[]
for f in F:
    sm={n:int(q.split('~')[1]) if '~' in q else 0 for n,q in my.items()}; p={n:q.split('~')[0].replace("{frame}",f["id"]) for n,q in my.items()}; g={k:f"{B}/{S}/maps/noaa/{f['id']}.{k}.grib2.gz" for k in("base","hsr")}
    if not all(os.path.exists(x) for x in list(p.values())+list(g.values())): continue
    d=json.load(gzip.open(f"{B}/{S}/truth/{f['id']}.json.gz")); L=[]
    if truth=="line": L=[(s["lat"],s["lon"],s["line"][d["back"]+LAG]!=".",s["clear"]) for s in d["stations"] if s["line"][d["back"]+LAG]!="?"]
    else:
        q=f"{B}/proof/data/one/{f['id']}.json"
        if not os.path.exists(q): continue
        O=json.load(open(q)); P={s["id"]:s for s in d["stations"]}
        for i,m in O.items():
            s=P.get(i)
            if s is None: continue
            if truth=="one":
                t=(m.get(str(LAG)) or [None,""])[1].strip().upper()
                if not t or t in("M",) or t[0] in "?M": continue
                L.append((s["lat"],s["lon"],not t.startswith("NP"),s["clear"]))
            else:
                x=[m[str(k)][0] for k in range(3,21) if str(k) in m and m[str(k)][0] is not None]
                if len(x)<15: continue
                w=sum(x)>=.01; t=[m[str(k)][1].strip().upper() for k in range(0,24) if str(k) in m]
                if not w and any(not z.startswith("NP") for z in t if z): continue      # the bucket can't settle drizzle: left out
                L.append((s["lat"],s["lon"],w,s["clear"]))
    if len(L)<50: continue
    la,lo=np.array([x[0] for x in L]),np.array([x[1] for x in L]); V={k:np.where(grib(g[k],la,lo)<=-90,-99.,0) for k in ()}
    for k in g: x=grib(g[k],la,lo); V["NOAA "+k]=np.where(x<=-90,-99.,x)
    for n in p: V[n]=even_out(p[n],la,lo,sm[n]) if sm[n] else ours(p[n],la,lo)
    rows.append((f,np.array([x[2] for x in L]),V,la,lo,np.array([x[3] for x in L])==1)); used.append(f["case"])
N=list(rows[0][2]); cs=sorted(set(used)); print(f"{S} {which}, truth {truth}, {LAG} min later, echo from {CUT:g} dBZ: {len(rows)} moments, {len(cs)} storms, {sum(r[1].sum() for r in rows)} wet, {sum((~r[1]).sum() for r in rows)} dry")
rg=np.random.default_rng(9); D=[np.arange(len(cs))]+[rg.integers(0,len(cs),len(cs)) for _ in range(1500)]; W=np.array([[np.sum(d==cs.index(c)) for c in used] for d in D],float); wn=np.array([r[1].sum() for r in rows],float)
C=np.arange(CUT,61,.5); T={}
for n in N:
    see=np.array([[(r[2][n][r[1]]>=c).sum() for c in C] for r in rows],float); fal=np.array([[(r[2][n][~r[1]]>=c).mean() for c in C] for r in rows]); w=W*wn; T[n]=(100*(W@see)/w.sum(1)[:,None],100*(w@fal)/w.sum(1)[:,None])
ci=lambda x:"(%+.1f to %+.1f)"%tuple(np.percentile(x[1:],[2.5,97.5]))
score=lambda n:(T[n][0][:,0]+100-T[n][1][:,0])/2
for n in N: print("  %-14s score %.1f  rain seen %.1f  dry empty %.1f"%(n,score(n)[0],T[n][0][0,0],100-T[n][1][0,0]))
def eq(a,b):
    q=np.minimum(T[a][1][:,0],T[b][1][:,0]); f=lambda n:np.array([np.interp(q[k],T[n][1][k,::-1],T[n][0][k,::-1]) for k in range(len(q))]); return f(a)-f(b)
for n in N[2:]:
    for r in N[:2]:
        d=eq(n,r); s=score(n)-score(r); per=[]
        for c in cs:
            k=[i for i,u in enumerate(used) if u==c]; 
            if wn[k].sum()<5: continue
            g=lambda m:np.sum([(rows[i][2][m][rows[i][1]]>=CUT).sum() for i in k])/wn[k].sum()-np.sum([wn[i]*(rows[i][2][m][~rows[i][1]]>=CUT).mean() for i in k])/wn[k].sum(); per.append(g(n)-g(r))
        print("  %-10s - %-9s as shown %+.1f %s | equal false echo %+.1f %s | as shown better in %d, worse in %d of %d storms"%(n,r,s[0],ci(s),d[0],ci(d),sum(x>1e-9 for x in per),sum(x<-1e-9 for x in per),len(per)))
