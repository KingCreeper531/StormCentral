"""Hours for the extra moments, from station reports only: storms with much rain or snow far from radars or in the mountains, and clear dry nights."""
import json,gzip,csv,io,urllib.request,urllib.parse,collections,time,random,datetime as dt
S=json.load(gzip.open('../../stick/places.json.gz')); W=[k for k,v in S.items() if v['radar_km']>170 or (v['relief']>=500 and v['lon']<-104)]
def pull(st,t0,t1,data):
    q=[("station",s) for s in st]+[("data",d) for d in data]+[("report_type","3")]+[("year1",t0.year),("month1",t0.month),("day1",t0.day),("hour1",t0.hour),("minute1",0),("year2",t1.year),("month2",t1.month),("day2",t1.day),("hour2",t1.hour),("minute2",t1.minute),("tz","Etc/UTC"),("format","onlycomma"),("latlon","yes")]
    for w in (3,20,40,60,90,120):
        time.sleep(w)
        try: return list(csv.DictReader(io.StringIO(urllib.request.urlopen("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?"+urllib.parse.urlencode(q),timeout=100).read().decode("utf8","replace"))))
        except Exception as e: print(e,flush=True)
    return []
D={"tune":"2026-04-01 2026-11-01 2025-10-13 2025-11-16 2025-03-13 2026-04-26 2025-08-26 2025-05-05".split(),"check":"2026-01-01 2026-10-22 2025-02-14 2026-04-11 2025-05-18 2025-12-17 2026-09-28 2025-03-31 2026-08-13".split()}
P=("RA","SN","DZ","UP","PL","GS"); out={}
for s,days in D.items():
    for d in days:
        t=dt.datetime.strptime(d,"%Y-%m-%d")+dt.timedelta(hours=6); c=collections.defaultdict(set)
        for r in pull(W,t,t+dt.timedelta(hours=23,minutes=59),("wxcodes",)):
            if any(p in r["wxcodes"] for p in P) and "VC" not in r["wxcodes"]: c[r["valid"][:13]].add(r["station"])
        b=sorted(c,key=lambda h:-len(c[h])); a=b[0]; g=lambda x:dt.datetime.strptime(x,"%Y-%m-%d %H"); z=next((x for x in b if abs((g(x)-g(a)).total_seconds())>=5*3600),None); out[s+" "+d]=[a,z]; print(s,d,a,len(c[a]),z,len(c[z]) if z else 0,flush=True)
N="2025-12-03 10,2026-01-20 09,2026-02-05 10,2026-03-02 10,2025-01-22 10,2025-02-25 10,2026-04-21 06,2026-05-20 06,2026-09-10 05,2026-09-21 05,2025-09-28 05,2025-10-05 05,2025-05-25 06,2026-08-28 06,2026-07-28 08,2025-11-06 06".split(",")
for h in N:
    t=dt.datetime.strptime(h,"%Y-%m-%d %H"); q={}
    for r in pull([],t,t+dt.timedelta(minutes=59),("wxcodes","skyc1")):
        try: la,lo=float(r["lat"]),float(r["lon"])
        except ValueError: continue
        if 24<la<49.6 and -125.5<lo<-66: q[r["station"]]=(lo,r["skyc1"]=="CLR" and r["wxcodes"] in("M",""))
    pl=[v[1] for v in q.values() if -104<v[0]<-88]; al=[v[1] for v in q.values()]; out["clear "+h]=[sum(al)/max(1,len(al)),sum(pl)/max(1,len(pl))]; print("clear",h,len(al),"clear share, country %.2f plains %.2f"%tuple(out["clear "+h]),flush=True)
json.dump(out,open("../data/hours.json","w"))
