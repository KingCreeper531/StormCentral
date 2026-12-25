import json,csv,datetime as D
B="https://noaa-%s.s3.amazonaws.com"; J=[]
for r in csv.DictReader(open("days.csv")):
    if r["used_for"] not in("proof_1_first_mix","proof_3"): continue
    t=D.datetime.strptime(r["issue_utc"],"%Y-%m-%dT%H:%MZ"); run=t.replace(minute=0,hour=0 if t.hour<12 else 12); g=run-D.timedelta(hours=6); F=[]
    for h in range(1,121):
        v=run.hour+h
        if not(h<=36 or v%3==0): continue
        L={f"temp|{h}":f"TMP:2 m above ground:{h} hour fcst:"}
        if v%24==0 and h>=12: L[f"high|{h}"]=f"TMAX:2 m above ground:{h-12}-{h} hour max fcst:"
        if v%24==12 and h>=12: L[f"low|{h}"]=f"TMIN:2 m above ground:{h-12}-{h} hour min fcst:"
        F.append(dict(grid="nbm",url=f"{B%'nbm-grib2-pds'}/blend.{run:%Y%m%d}/{run:%H}/core/blend.t{run:%H}z.core.f{h:03d}.co.grib2",lines=L))
    H=lambda h:f"{B%'hrrr-bdp-pds'}/hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsfcf{h:02d}.grib2"
    for h in range(1,49): F.append(dict(grid="hrrr",url=H(h),lines={f"ht|{h}":f"TMP:2 m above ground:{h} hour fcst:"}|({"hz|0":"HGT:surface:1 hour fcst:"} if h==1 else {})))
    for h in range(6,121,3): F.append(dict(grid="gfs",url=f"{B%'gfs-bdp-pds'}/gfs.{g:%Y%m%d}/{g:%H}/atmos/gfs.t{g:%H}z.pgrb2.0p25.f{h:03d}",lines={f"gt|{h}":f"TMP:2 m above ground:{h} hour fcst:"}|({"gz|0":"HGT:surface:6 hour fcst:"} if h==6 else {})))
    F.append(dict(grid="nbm",url=f"{B%'urma-pds'}/urma2p5.20261220/urma2p5.t00z.2dvaranl_ndfd.grb2_wexp",lines={"nz|0":"HGT:surface:anl:"}))
    J.append(dict(name="mtn-"+r["issue_utc"].replace(":",""),files=F))
json.dump(J,open("j-mtn.json","w")); print(len(J),sum(len(f["lines"]) for f in J[0]["files"]))
