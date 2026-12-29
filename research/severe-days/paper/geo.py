import numpy as np, json, contourpy, zipfile, io, shapefile, datetime as dt
B="/tmp/claude-0/s/936160445225/scratchpad/"; Z=np.load(B+"paper/all.npz",allow_pickle=True); lat,lon=Z["lat"],Z["lon"]; days=list(Z["days"])
la=np.arange(24,50.1,.5); lo=np.arange(-125.5,-66,.5); I=np.round((lat-24)/.5).astype(int); K=np.round((lon+125.5)/.5).astype(int)
def rings(p,t):
    g=np.zeros((len(la),len(lo))); g[I,K]=p
    land=np.zeros_like(g,bool); land[I,K]=True
    # over water beside land: the nearest land's, so that an area doesn't end before the coast
    for _ in range(1):
        h=g.copy()
        for i in range(1,len(la)-1):
            for j in range(1,len(lo)-1):
                if not land[i,j]:
                    q=[g[i+a,j+b] for a in(-1,0,1) for b in(-1,0,1) if land[i+a,j+b]]
                    if q: h[i,j]=np.mean(q)
        g=h
    out=[]
    for l in contourpy.contour_generator(lo,la,g).lines(t):
        if len(l)>5: out.append(np.round(l,2).tolist())
    return out
def spc(day,run):
    z=zipfile.ZipFile(f"{B}sv/o/spc_{day}_2026.zip"); n=[x[:-4] for x in z.namelist() if x.endswith(".shp")][0]
    r=shapefile.Reader(**{k:io.BytesIO(z.read(f"{n}.{k}")) for k in("shp","shx","dbf")}); c={}
    for s in r.iterShapeRecords():
        q=s.record.as_dict(); t=str(q["PRODISS"])
        if t[:8]==run and "0400"<=t[8:]<"1200" and s.shape.points and q["CATEGORY"]!="CATEGORICAL":
            pts=s.shape.points; pr=list(s.shape.parts)+[len(pts)]
            c.setdefault(t,[]).append(dict(step=q["THRESHOLD"],cat=q["CATEGORY"],rings=[[[round(x,2),round(y,2)] for x,y in pts[a:b]] for a,b in zip(pr,pr[1:])]))
    return c[min(c)] if c else []
i=days.index("2026-06-11"); o={}
for l in range(3,8):
    o[l]=dict(date=str(dt.date(2026,6,11)+dt.timedelta(l-1)),spc=spc(l,"20260611"),o15=rings(Z["P"][l-2][i],.15),o30=rings(Z["P"][l-2][i],.30),max=float(Z["P"][l-2][i].max()))
    print(l,o[l]["date"],[(s["step"],s["cat"]) for s in o[l]["spc"]],len(o[l]["o15"]),len(o[l]["o30"]))
# a place for the second proposal: in ours on days 3 and 4
P=Z["P"][:,i]; M=Z["M"][:,i]
for n,a,b in (("Omaha, NE",41.26,-95.93),("Des Moines, IA",41.59,-93.62),("Wichita, KS",37.69,-97.34),("Kansas City, MO",39.1,-94.58),("Chicago, IL",41.88,-87.63),("Minneapolis, MN",44.98,-93.27)):
    k=np.argmin((lat-a)**2+(lon-b)**2); print(n,[round(float(x),2) for x in P[:,k]],M[:,k].tolist())
json.dump(o,open(B+"paper/geo.json","w"))
