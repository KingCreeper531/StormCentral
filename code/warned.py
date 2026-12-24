"""Strongest echo inside every tornado and severe thunderstorm warning, ours and NOAA's. python3 code/warned.py"""
import json,os,sys,urllib.request; sys.path.insert(0,"code"); import numpy as np,noaa; from scipy import ndimage as nd; from matplotlib.path import Path; from net import H
LA=54.995-np.arange(3500)/100; LO=-129.995+np.arange(7000)/100; rows=[]; os.makedirs("data/sbw",exist_ok=True)
for f in json.load(open("data/severe.json"))["frames"]:
    p="data/sbw/%s.json"%f["id"]
    if not os.path.exists(p): r=H.request("GET","https://mesonet.agron.iastate.edu/geojson/sbw.geojson?ts="+f["time"]); assert r.status==200,r.status; open(p,"wb").write(r.data)
    g=f"maps/E4/{f['id']}.v2.grid"
    o=noaa.lev(np.fromfile(g,np.uint8).reshape(3500,7000)); b=noaa.read(f"raw/{f['id']}/base.gz"); h=noaa.read(f"raw/{f['id']}/hsr.gz")
    for w in json.load(open(p))["features"]:
        q=w["properties"]
        if q["phenomena"] not in("TO","SV") or q["significance"]!="W": continue
        for poly in w["geometry"]["coordinates"]:
            c=np.array(poly[0])[:,:2]; j0,j1=int((54.995-c[:,1].max())*100)-8,int((54.995-c[:,1].min())*100)+9; i0,i1=int((c[:,0].min()+129.995)*100)-8,int((c[:,0].max()+129.995)*100)+9
            if j0<0 or i0<0 or j1>3500 or i1>7000: continue
            X,Y=np.meshgrid(LO[i0:i1],LA[j0:j1]); m=Path(c).contains_points(np.c_[X.ravel(),Y.ravel()]).reshape(X.shape); m6=nd.binary_dilation(m,np.ones((3,3)),6); s=(slice(j0,j1),slice(i0,i1)); own=~np.isnan(o[s]); k=lambda a,z:float(np.nanmax(np.where(z,a[s],-99)))
            rows.append(dict(id=f["id"],kind=q["phenomena"],wfo=q["wfo"],n=q["eventid"],lat=round(float(c[:,1].mean()),2),lon=round(float(c[:,0].mean()),2),ours_share=float((own&m).sum()/max(1,m.sum())),ours=k(o,m),base=k(b,m),low=k(h,m),ours6=k(o,m6),base6=k(b,m6),share=float(((b[s]>=30)&m&~own).sum())))
json.dump(rows,open("data/warned4.json","w")); d=np.array([r["ours"]-r["base"] for r in rows]); d6=np.array([r["ours6"]-r["base6"] for r in rows])
print(len(rows),"warnings,",sum(r["kind"]=="TO" for r in rows),"of them tornado; ours minus base: middle %+.1f, lowest %+.1f, misses %d; with 6 km around: misses %d"%(np.median(d),d.min(),(d<-3).sum(),(d6<-3).sum()))
for r in sorted(rows,key=lambda r:r["ours"]-r["base"])[:int(max(6,(d<-3).sum()))]: print({k:(round(v,2) if isinstance(v,float) else v) for k,v in r.items()})
