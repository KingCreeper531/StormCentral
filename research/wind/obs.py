import json,glob,os,time,urllib.request as U,datetime as D
os.makedirs("obs",exist_ok=True)
need={}
for f in glob.glob("late/*.json"):
    d=f[5:15]
    for sid,g,b,t in json.load(open(f)):
        if max(.802*max(g)+.462*max(b)-2.506,max(.7*x+.3*y for x,y in zip(g,b)),max(b))>=50: need.setdefault(d,set()).add(sid)
print(len(need),sum(map(len,need.values())),flush=True)
from days import A,B
keep={str(d) for S in(A,B) for d in sorted(S)[::2]}
for d in sorted(need):
    f=f"obs/{d}.csv"
    if os.path.exists(f): continue
    a=D.date.fromisoformat(d); z=a+D.timedelta(days=1)
    u=f"https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?{'&'.join('station='+s for s in sorted(need[d]))}&data=sknt&data=gust&data=peak_wind_gust&data=peak_wind_time&sts={a}T17:00Z&ets={z}T16:00Z&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&trace=empty&report_type=3&report_type=4"
    for i in range(5):
        try: b=U.urlopen(U.Request(u,headers={"User-Agent":"weather-page-test"}),timeout=200).read(); assert b.startswith(b"station"),b[:100]; open(f,"wb").write(b); break
        except Exception as e: print(d,repr(e)[:120],getattr(e,"read",lambda:b"")()[:100],flush=True); time.sleep(180)
    time.sleep(30)
print("DONE")
