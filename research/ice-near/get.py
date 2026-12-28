import urllib.request as U,time,os
def get(u,f):
    if os.path.exists(f): return
    for i in range(4):
        try:
            b=U.urlopen(U.Request(u,headers={"User-Agent":"weather-page-test"}),timeout=280).read(); assert b.count(b"\n")>300,b[:120]; open(f,"wb").write(b); print(f,len(b),flush=True); break
        except Exception as e: print(f,repr(e)[:120],flush=True); time.sleep(600)
    time.sleep(120)
Q="https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?network={n}_ASOS&{d}&year1={a[0]}&month1={a[1]}&day1={a[2]}&year2={b[0]}&month2={b[1]}&day2={b[2]}&tz=Etc/UTC&format=onlycomma&latlon={l}&elev={l}&missing=empty&trace=empty&report_type=3&report_type=4"
J=[(s,m) for m in ("feb","dec") for s in ("MN","WI","MI","PA")]+[(s,"aug") for s in ("KS","IL","GA","FL")]
T={"feb":((2025,2,1),(2025,3,1)),"dec":((2025,12,1),(2026,1,1)),"aug":((2025,8,5),(2025,8,15))}
for s,m in J:
    a,b=T[m]
    get(Q.format(n=s,d="data=wxcodes&data=tmpf",a=a,b=b,l="no"),f"m/{s}-{m}.csv")
for s,m in J:
    a=T[m][0]; get(Q.format(n=s,d="data=metar",a=a,b=(a[0],a[1],a[2]+1),l="yes"),f"m/{s}-{m}-raw.csv")
print("DONE")
