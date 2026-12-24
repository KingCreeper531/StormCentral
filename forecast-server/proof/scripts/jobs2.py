# older runs: the same fields from runs 6, 12 and 24 h before; the Blend, the HRRR (t, gust, hourly wind) and the GFS's temperature
import json,sys,csv,datetime as D
S="."; sets,ages,out=sys.argv[1].split(","),[int(a) for a in sys.argv[2].split(",")],sys.argv[3]; J=[]; sys.argv=["x","nbm","none","/dev/null"]
B="https://noaa-%s.s3.amazonaws.com"; PP="prob >0.254:prob fcst 255/255"
for r in csv.DictReader(open("days.csv")):
    if r["used_for"] not in sets: continue
    t=D.datetime.strptime(r["issue_utc"],"%Y-%m-%dT%H:%MZ")
    for A in ages:
        run=t.replace(minute=0,hour=0 if t.hour<12 else 12)-D.timedelta(hours=A); name=r["issue_utc"].replace(":",""); files=[]
        for h in range(1,265):
            v=run.hour+h
            if not(h<=36 or (h<=192 and v%3==0) or v%6==0): continue
            L={k:f"{l}:{h} hour fcst:" for k,l in(("temp","TMP:2 m above ground"),("wind","WIND:10 m above ground"),("gust","GUST:10 m above ground"),("cloud","TCDC:surface"))}
            if h<=48: L|={"pop1":f"APCP:surface:{h-1}-{h} hour acc fcst:{PP}","rain1":f"APCP:surface:{h-1}-{h} hour acc fcst:"}
            if v%6==0 and h>=6: L|={"rain6":f"APCP:surface:{h-6}-{h} hour acc fcst:","pop6":f"APCP:surface:{h-6}-{h} hour acc fcst:{PP}"}
            if v%24==0 and h>=12: L["high"]=f"TMAX:2 m above ground:{h-12}-{h} hour max fcst:"
            if v%24==12 and h>=12: L["low"]=f"TMIN:2 m above ground:{h-12}-{h} hour min fcst:"
            files.append(dict(grid="nbm",url=f"{B%'nbm-grib2-pds'}/blend.{run:%Y%m%d}/{run:%H}/core/blend.t{run:%H}z.core.f{h:03d}.co.grib2",lines={f"{k}|{h}":x for k,x in L.items()}))
        for h in range(1,49): files.append(dict(grid="hrrr",url=f"{B%'hrrr-bdp-pds'}/hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsfcf{h:02d}.grib2",lines={f"ht|{h}":f"TMP:2 m above ground:{h} hour fcst:",f"hg|{h}":f"GUST:surface:{h} hour fcst:",f"hm|{h}":f"WIND:10 m above ground:{h-1}-{h} hour max fcst:"}))
        g=run-D.timedelta(hours=6)
        for h in range(6,265,3): files.append(dict(grid="gfs",url=f"{B%'gfs-bdp-pds'}/gfs.{g:%Y%m%d}/{g:%H}/atmos/gfs.t{g:%H}z.pgrb2.0p25.f{h:03d}",lines={f"gt|{h}":f"TMP:2 m above ground:{h} hour fcst:"}))
        J.append(dict(name=f"old{A:02d}-{name}",files=files))
json.dump(J,open(out,"w")); print(len(J),sum(len(f["lines"]) for f in J[0]["files"]))
