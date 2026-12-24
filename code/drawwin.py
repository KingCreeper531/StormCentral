"""Draws the winter test's moments by RULES-WINTER.md. Only station reports are looked at. python3 code/drawwin.py"""
import sys,os,json,random,re,glob; sys.path.insert(0,"code"); from iem import *
D=dt.datetime; r=random.Random(102); used={D(2024,9,27)}
for f in glob.glob("data/*.json")+glob.glob("used/*.json")+glob.glob("../res/research/radar-map/**/frames.json",recursive=True):
    if f.endswith("win.json") or f.endswith("trainwin.json"): continue
    for y,m,d in re.findall(r'"(20\d\d)-(\d\d)-(\d\d)[T "]',open(f).read()): used.add(D(int(y),int(m),int(d)))
days=[a+dt.timedelta(days=i) for a,n in((D(2022,10,1),212),(D(2023,10,1),213)) for i in range(n)]; assert days[211]==D(2023,4,30) and days[-1]==D(2024,4,30)
free=[d for d in days if not any(abs((d-u).days)<=1 for u in used)]; print(len(days),"days,",len(free),"free")
def reports(h):
    s={}
    for q in pull(h,h+dt.timedelta(minutes=59),("wxcodes",)):
        try: la,lo=float(q["lat"]),float(q["lon"])
        except ValueError: continue
        if len(q["station"])!=3 or not(24<la<49.6 and -125.5<lo<-66): continue
        w=q["wxcodes"]; a=s.setdefault(q["station"],[region(lo),False,False,False])
        for c in w.split():
            if "VC" in c or "BL" in c or "DR" in c: continue
            a[1]|=any(p in c for p in P); a[2]|="SN" in c or "SG" in c; a[3]|="FZRA" in c or "FZDZ" in c or "PL" in c or ("RA" in c and "SN" in c)
        cs=[c for c in w.split() if "VC" not in c]; a[3]|=any("RA" in c for c in cs) and any("SN" in c and "BL" not in c and "DR" not in c for c in cs)
    o={g:(sum(a[1] for a in s.values() if a[0]==g),sum(a[0]==g for a in s.values())) for g in "WME"}; o["snow"]=sum(a[2] for a in s.values()); o["ice"]=sum(a[3] for a in s.values()); return o
F=[]; at=[]; M=sorted({(d.year,d.month) for d in days}); r.shuffle(M)
def draw(kind,pool,ok):
    for d in r.sample(pool,len(pool)):
        t=d+dt.timedelta(hours=r.randrange(24),minutes=r.randrange(60),seconds=r.randrange(60))
        if any(abs((t-x).total_seconds())<3*86400 for x in at): continue
        w=reports(t.replace(minute=0,second=0)); g=ok(w)
        if g: at.append(t); F.append(dict(id=f"{t:%y%m%d-%H%M}",time=f"{t:%Y-%m-%dT%H:%M:%SZ}",kind=kind,region=g,set="winter",case=f"{t:%y%m%d}",wet=w)); print(len(F),F[-1]["time"],kind,g,w,flush=True); return True
    return False
ICE=lambda w:"all" if w["ice"]>=10 else None; SNOW=lambda w:"all" if w["snow"]>=40 else None; wet=lambda w,g:w[g][0]>=12 and w[g][0]>=.06*w[g][1]; turn=0
def any_():
    global turn
    g="WME"[turn%3]; m=M[turn%len(M)]; turn+=1; one=lambda w:g if wet(w,g) else None
    return draw("any",[d for d in free if (d.year,d.month)==m],one) or draw("any",free,one) or draw("any",free,lambda w:next((x for x in "WME" if wet(w,x)),None))
def more(kind): return (kind!="any" and draw(kind,free,ICE if kind=="ice" else SNOW)) or any_()
n=0
while n<10 and draw("ice",free,ICE): n+=1
k=0
while k<20 and draw("snow",free,SNOW): k+=1
print(n,"with ice or mixed rain,",k,"with snow",flush=True)
while len(F)<100 and any_(): pass
# one more for each that was left out for missing files, in the order they were left out
out=list(dict.fromkeys(l.split()[0] for l in open("data/win_out.txt") if l.strip())) if os.path.exists("data/win_out.txt") else []
for i in out:
    f=next(f for f in F if f["id"]==i); print("left out:",i,"; one more of its kind:",more(f["kind"]),flush=True)
F=[f for f in F if f["id"] not in out]; F.sort(key=lambda f:f["time"]); json.dump(dict(seed=102,frames=F),open("data/win.json","w"),indent=1); print(len(F),"moments,",{k:sum(f["kind"]==k for f in F) for k in("ice","snow","any")})
