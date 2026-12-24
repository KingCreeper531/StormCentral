# official warnings in effect at each hour, per airport and stretch point, with the time each was first issued
import json,os,subprocess,datetime as D,shapefile,shapely,numpy as np,time,zipfile,io,sys
from shapely.geometry import shape
K={"ice":{"IS.W","WS.W","WW.Y","ZR.Y","BZ.W","LE.W","LE.Y","IP.W","IP.Y"},"snow":{"WS.W","WW.Y","BZ.W","LE.W","LE.Y","SQ.W","HS.W","BS.Y"},"fog":{"FG.Y","ZF.Y"},"gust":{"HW.W","WI.Y","EW.W","BZ.W"}}
hours=json.load(open("hours.json"));S=json.load(open("stretches.json"));sp=[q for s in S for q in s["p"]];os.makedirs("wwa",exist_ok=True)
for t in hours:
    o=f"wwa/{t}.json"
    if os.path.exists(o): continue
    while not os.path.exists(f"near/{t}.json"): time.sleep(3)
    d=D.datetime.fromtimestamp(t/1000,D.timezone.utc);z=f"wwa/{t}.zip"
    for a in range(5):
        if os.path.exists(z) and zipfile.is_zipfile(z): break
        subprocess.run(["curl","-sf","-m","90","-o",z,f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py?accept=shapefile&timeopt=2&year3={d.year}&month3={d.month}&day3={d.day}&hour3={d.hour}&minute3=0"]);time.sleep(1+a*5)
    f=zipfile.ZipFile(z);n=[x for x in f.namelist() if x.endswith(".shp")][0][:-4];r=shapefile.Reader(shp=io.BytesIO(f.read(n+".shp")),dbf=io.BytesIO(f.read(n+".dbf")),shx=io.BytesIO(f.read(n+".shx")))
    P=np.array([[x[2],x[1]] for x in json.load(open(f"near/{t}.json"))]+[[q[1],q[0]] for q in sp]);pts=shapely.points(P);tree=shapely.STRtree(pts);out={k:{} for k in K}
    for s in r.iterShapeRecords():
        c=s.record["PHENOM"]+"."+s.record["SIG"];ks=[k for k in K if c in K[k]]
        if not ks: continue
        iss=D.datetime.strptime(s.record["INIT_ISS"] or s.record["ISSUED"],"%Y%m%d%H%M").replace(tzinfo=D.timezone.utc).timestamp()*1000;age=(t-iss)/3.6e6
        g=shape(s.shape.__geo_interface__)
        for i in tree.query(g if g.is_valid else g.buffer(0),predicate="intersects"):
            for k in ks: out[k][int(i)]=max(out[k].get(int(i),-1e9),age)
    json.dump(out,open(o,"w"))
print("warnings done")
