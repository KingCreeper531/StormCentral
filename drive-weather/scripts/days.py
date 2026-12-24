import shapefile,zipfile,io,json,glob,subprocess,time,os,warnings
extra=["2025-03-14T23","2025-03-15T20","2025-04-02T23","2025-05-16T23","2025-06-20T06","2025-08-10T01","2026-01-25T12","2025-07-04T09"]
fs=sorted(glob.glob("wwa/*.zip"))[::5][:10]
for e in extra:
    y,m,r=e.split("-");d,h=r.split("T");o=f"days/{e}.zip"
    if not os.path.exists(o): subprocess.run(["curl","-sf","-m","90","-o",o,f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py?accept=shapefile&timeopt=2&year3={y}&month3={int(m)}&day3={int(d)}&hour3={int(h)}&minute3=0"]);time.sleep(1.5)
    fs.append(o)
for z in fs:
    f=zipfile.ZipFile(z);n=[x for x in f.namelist() if x.endswith(".shp")][0][:-4];r=shapefile.Reader(shp=io.BytesIO(f.read(n+".shp")),dbf=io.BytesIO(f.read(n+".dbf")),shx=io.BytesIO(f.read(n+".shx")));out=[];S=0
    iso=lambda s:f"{s[:4]}-{s[4:6]}-{s[6:8]}T{s[8:10]}:{s[10:12]}:00Z"
    for i,s in enumerate(r.iterShapeRecords()):
        g=s.shape.__geo_interface__;c=s.record
        out.append(dict(id=str(i),event=c["PHENOM"]+"."+c["SIG"],effective=iso(c["ISSUED"]),expires=iso(c["EXPIRED"]),ends=None,geometry=dict(type=g["type"],coordinates=g["coordinates"]),storm=c["GTYPE"]=="P"));S+=c["GTYPE"]=="P"
    json.dump(out,open("days/"+os.path.basename(z)[:-4]+".json","w"));print(z,len(out),"storm-based",S)
