# Hourly METARs per airport from IEM (public), 2024-12-02..2026-12-23. One request at a time.
import csv,os,time,urllib.request,gzip
rows=list(csv.DictReader(open("stations.csv"))); os.makedirs("obs/h",exist_ok=True)
for k in range(0,len(rows),6):
    f=f"obs/h/{k:03d}.csv.gz"
    if os.path.exists(f): continue
    u="https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?data=tmpf&data=sknt&data=gust&data=p01i&data=skyc1&data=skyc2&data=skyc3&data=skyc4&data=wxcodes&data=ice_accretion_1hr&data=peak_wind_gust&year1=2024&month1=12&day1=2&year2=2026&month2=12&day2=24&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&trace=0.0001&direct=no&report_type=3&report_type=4&"+"&".join("station="+r["id"] for r in rows[k:k+6])
    for a in range(5):
        try:
            b=urllib.request.urlopen(u,timeout=300).read(); break
        except Exception as e: print(k,e,flush=True); time.sleep(20*(a+1))
    else: continue
    open(f+".t","wb").write(gzip.compress(b,4)); os.rename(f+".t",f); print(k,len(b),flush=True); time.sleep(1)
