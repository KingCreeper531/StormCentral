"""Hours full of hail and tornado reports, drawn from storm reports only. Exam year. -> data/severe.json ; and hours at airport radars for the test of the present second -> data/now.json"""
import sys,json,random,collections; sys.path.insert(0,"code"); from iem import *
r=random.Random(77); days=[dt.datetime(2024,3,1)+dt.timedelta(days=i) for i in range(270)]; r.shuffle(days); F=[]
for d in days:
    if len(F)==8: break
    if abs((d-dt.datetime(2024,9,27)).days)<=2: continue
    u=f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/lsr.py?sts={d:%Y-%m-%dT12:%MZ}&ets={d+dt.timedelta(days=1):%Y-%m-%dT12:%MZ}&fmt=csv"; c=collections.Counter()
    for x in csv.DictReader(io.StringIO(get(u).decode("utf8","replace"))):
        if x.get("TYPETEXT") in("HAIL","TORNADO"): c[x["VALID"][:10]]+=5 if x["TYPETEXT"]=="TORNADO" else 1
    if sum(c.values())<60: continue
    h=max(c,key=c.get); t=dt.datetime.strptime(h,"%Y%m%d%H").replace(minute=r.randrange(60),second=r.randrange(60)); F.append(dict(id=f"s{t:%y%m%d-%H%M}",time=f"{t:%Y-%m-%dT%H:%M:%SZ}",kind="severe",region="all",set="severe",case=f"{d:%y%m%d}",reports=sum(c.values())))
F.sort(key=lambda f:f["time"]); json.dump(dict(frames=F),open("data/severe.json","w"),indent=1); [print(f["time"],f["reports"]) for f in F]
