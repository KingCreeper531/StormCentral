"""Draws the summer test's moments by RULES-SUMMER.md. Only station reports are looked at. python3 code/drawsum.py"""
import sys,json,random,calendar,re,glob,os; sys.path.insert(0,"code"); from iem import *
D=dt.datetime; r=random.Random(101); used=set()
def days(o):
    if isinstance(o,dict): [days(x) for x in o.values()]
    elif isinstance(o,list): [days(x) for x in o]
    elif isinstance(o,str):
        for y,m,d in re.findall(r"(20\d\d)-(\d\d)-(\d\d)",o): used.add(D(int(y),int(m),int(d)))
files=[f for f in glob.glob("data/*.json") if os.path.basename(f) in("exam.json","train.json","severe.json","farm.json","farmin.json","now.json","now2.json","tor.json","sum.json")]+[f for f in glob.glob("../res/**/*.json",recursive=True) if "node_modules" not in f and re.search(r"frames|moments|exam|days",os.path.basename(f))]
files=[f for f in files if not f.endswith("sum.json")]
for f in files: days(json.load(open(f)))
used={D(u.year,u.month,u.day) for u in used}|{D(2024,9,27)}; s24=sorted(u for u in used if u.year==2024 and 5<=u.month<=9); print(len(files),"files;",len(s24),"used days in May to September 2024:"," ".join(f"{u:%m%d}" for u in s24))
free=[d for d in(D(2024,5,1)+dt.timedelta(days=i) for i in range(153)) if not any(abs((d-u).days)<=1 for u in s24)]; print(len(free),"days free")
F=[]; taken={g:[] for g in "WME"}
for m in range(5,10):
    for i in range(2):
        for g in "WME":
            n=calendar.monthrange(2024,m)[1]; best=None; got=None
            for d in r.sample(range(1,n+1),n):
                t=D(2024,m,d,r.randrange(24),r.randrange(60),r.randrange(60)); day=D(2024,m,d)
                if day not in free or any(abs((day-x).days)<3 for x in taken[g]): continue
                w=wet_share(t.replace(minute=0,second=0)); a,q=w[g]
                if a>=12 and a>=.06*q: got=(t,w); break
                if best is None or a/q>best[2]: best=(t,w,a/q)
            if not got:
                if not best: print("no free day left:",m,g); continue
                got=best[:2]; print("no day passed, the wettest hour drawn:",got[0],g)
            t,w=got; taken[g].append(D(2024,m,t.day)); F.append(dict(id=f"{t:%y%m%d-%H%M}",time=f"{t:%Y-%m-%dT%H:%M:%SZ}",kind="rain",region=g,set="summer",case=f"{t:%y%m%d}",wet=w))
F.sort(key=lambda f:f["time"]); json.dump(dict(seed=101,frames=F),open("data/sum.json","w"),indent=1); print(len(F)); [print(f["time"],f["region"],f["wet"]) for f in F]
