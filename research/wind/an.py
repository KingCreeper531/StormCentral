import json,csv,glob,random,collections as C,datetime as D
from days import A,B
O={}
for f in glob.glob("ob/*_ASOS.csv"):
    for r in csv.DictReader(open(f)):
        g,w=r["max_wind_gust_kts"],r["max_wind_speed_kts"]
        v=[float(x) for x in(g,w) if x not in("","None","M")]
        O[r["station"],r["day"]]=(float(g)*1.15078 if g not in("","None","M") else None, float(w)*1.15078 if w not in("","None","M") else None)
P={p["sid"]:p for x in json.load(open("net.json"))["features"] for p in[x["properties"]]}
AL=C.defaultdict(list)
try:
    for f in glob.glob("ob/ww*.csv"):
        for r in csv.DictReader(open(f)): AL[r["ugc"]].append((r["utc_issue"],r["utc_expire"],r["phenomena"]))
except KeyError as e: print("alerts",e)
def dt(s): 
    s=s.replace("-","").replace("T","").replace(" ","").replace(":","")[:12]; return D.datetime.strptime(s,"%Y%m%d%H%M")
R=[]; lost=0
for nm,S in(("A",A),("B",B)):
    for d in S:
        try: rows=json.load(open(f"f/{d}.json"))
        except Exception: continue
        for sid,fig,n,b,gsd,t01,hrs,lo,wsp,h40 in rows:
            o=O.get((sid,str(d)))
            if not o or o[1] is None: lost+=1; continue
            # Without a gust in any report the airport had none worth reporting: the strongest wind stands.
            g=max(o[0] or 0,o[1]); 
            if g>130 or g==0: lost+=1; continue
            u=P[sid].get("ugc_zone"); a=dt(f"{d:%Y%m%d}1000"); z=a+D.timedelta(hours=18)
            al={p for i,e,p in AL.get(u,[]) if dt(i)<z and dt(e)>a}
            R.append(dict(s=nm,d=str(d),sid=sid,f=fig,n=n,b=b,sd=gsd,th=t01,o=g,al=al,w=o[1],h40=h40,st=P[sid]["state"],km=0))
def ci(q,fn):
    by=C.defaultdict(lambda:[0,0])
    for r in q: by[r["d"]][0]+=fn(r); by[r["d"]][1]+=1
    v=list(by.values()); n=sum(x[1] for x in v)
    if not n: return "    -"
    random.seed(1); o=sorted(sum(a for a,_ in s)/sum(b for _,b in s) for s in([random.choice(v) for _ in v] for _ in range(400)))
    return f"{100*sum(a for a,_ in v)/n:3.0f}({100*o[10]:.0f}-{100*o[389]:.0f})"
if __name__=="__main__":
    print(len(R),"place-days, lost",lost,"days",{s:len({r['d'] for r in R if r['s']==s}) for s in"AB"}); med=lambda q:sorted(q)[len(q)//2]
    for name,fl in(("no thunder in the forecast",lambda r:r["th"]<20),("no thunder, no alert",lambda r:r["th"]<20 and not r["al"]),("no thunder, alert",lambda r:r["th"]<20 and r["al"])):
        print("\n==",name)
        for s in("A","B"):
            for lo,hi in((25,30),(30,35),(35,40),(40,45),(45,50),(50,55),(55,60),(60,99)):
                q=[r for r in R if r["s"]==s and fl(r) and lo<=r["f"]<hi]
                if q: print(s,f"{lo}-{hi}",f"n={len(q):5d} days={len({r['d'] for r in q}):3d} median {med([r['o'] for r in q]):.0f}, 1 in 10 under {sorted(r['o'] for r in q)[len(q)//10]:.0f}, over {sorted(r['o'] for r in q)[-max(1,len(q)//10)]:.0f} |",*[f">={t} {ci(q,lambda r:r['o']>=t-.6)}" for t in(30,35,40,45,50,58)],"| within 5",ci(q,lambda r:abs(r["o"]-r["f"])<=5),"alert",ci(q,lambda r:bool(r["al"])))
