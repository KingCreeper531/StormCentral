import csv,json,sys,datetime as D
S="."; what,sets,out=sys.argv[1:4]; sets=sets.split(",")
P=lambda s:D.datetime.strptime(s,"%Y-%m-%dT%HZ"); H=D.timedelta(hours=1); jobs=[]
def acc(a,b): return f"{a//24}-{b//24} day" if a%24==0 and b%24==0 and (b-a)>=24 else f"{a}-{b} hour"
for r in csv.DictReader(open(f"{S}/days.csv")):
    if r["used_for"] not in sets: continue
    t=D.datetime.strptime(r["issue_utc"],"%Y-%m-%dT%H:%MZ"); name=r["issue_utc"].replace(":",""); files=[]
    if what=="nbm":
        run=t.replace(hour=0 if t.hour<12 else 12,minute=0)
        for h in range(1,265):
            v=(run.hour+h); a3=v%3==0; a6=v%6==0
            if not(h<=36 or (h<=192 and a3) or a6): continue
            L={"temp":"TMP:2 m above ground:%d hour fcst:"%h,"wind":"WIND:10 m above ground:%d hour fcst:"%h,"gust":"GUST:10 m above ground:%d hour fcst:"%h,"cloud":"TCDC:surface:%d hour fcst:"%h}
            pp="prob >0.254:prob fcst 255/255"
            if h<=48: L|={"pop1":f"APCP:surface:{h-1}-{h} hour acc fcst:{pp}","rain1":f"APCP:surface:{h-1}-{h} hour acc fcst:"}
            if a6 and h>=6: L|={"rain6":f"APCP:surface:{h-6}-{h} hour acc fcst:","pop6":f"APCP:surface:{h-6}-{h} hour acc fcst:{pp}","snow6":f"ASNOW:surface:{h-6}-{h} hour acc fcst:","ice6":f"FICEAC:surface:{h-6}-{h} hour acc fcst:"}
            if a6 and h>=12: L|={"pop12":f"APCP:surface:{h-12}-{h} hour acc fcst:{pp}"}
            if v%24==0 and h>=12: L["high"]=f"TMAX:2 m above ground:{h-12}-{h} hour max fcst:"
            if v%24==12 and h>=12: L["low"]=f"TMIN:2 m above ground:{h-12}-{h} hour min fcst:"
            files.append(dict(grid="nbm",url=f"https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.{run:%Y%m%d}/{run:%H}/core/blend.t{run:%H}z.core.f{h:03d}.co.grib2",lines={f"{k}|{h}":v for k,v in L.items()}))
    else:
        base=lambda run,h,p:{f"{p}t|{h}":f"TMP:2 m above ground:{h} hour fcst:",f"{p}u|{h}":f"UGRD:10 m above ground:{h} hour fcst:",f"{p}v|{h}":f"VGRD:10 m above ground:{h} hour fcst:"}
        R=P(r["hrrr_run"]); N=P(r["hrrr_run_first_hours"]); g=P(r["gfs_run"])
        hu=lambda run,h:f"https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsfcf{h:02d}.grib2"
        for h in range(1,49): files.append(dict(grid="hrrr",url=hu(R,h),lines=base(R,h,"h")|{f"hg|{h}":f"GUST:surface:{h} hour fcst:",f"hr|{h}":f"APCP:surface:{acc(h-1,h)} acc fcst:",f"hc|{h}":f"TCDC:entire atmosphere:{h} hour fcst:"}|({f"hs|{h}":f"ASNOW:surface:0-{h//24 if h%24==0 else h} {'day' if h%24==0 else 'hour'} acc fcst:"} if h%6==0 else {})))
        for h in range(1,17): files.append(dict(grid="hrrr",url=hu(N,h),lines=base(N,h,"n")))
        for h in list(range(6,120,1))+list(range(120,265,3)):
            L=base(g,h,"g")|{f"gg|{h}":f"GUST:surface:{h} hour fcst:"}
            if h%3==0: L|={f"gc|{h}":f"TCDC:entire atmosphere:{h} hour fcst:"}
            if h%6==0: L|={f"gr|{h}":f"APCP:surface:{acc(h-6,h)} acc fcst:"}
            files.append(dict(grid="gfs",url=f"https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{g:%Y%m%d}/{g:%H}/atmos/gfs.t{g:%H}z.pgrb2.0p25.f{h:03d}",lines=L))
    jobs.append(dict(name=f"{what}-{name}",files=files))
json.dump(jobs,open(out,"w")); print(len(jobs),"jobs",sum(len(f["lines"]) for f in jobs[0]["files"]))
