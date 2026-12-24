"""Ground truth: what every US airport station with a rain/snow sensor said, minute by minute, around a frame's time.
python3 -I stations.py [frame ...]   writes ../truth/<frame>.json.gz ; no radar map is read here."""
import re,csv,io,sys,os,json,gzip,datetime as dt,collections,time
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from scan_days import pull
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=HERE+"/../truth/"
BACK,AHEAD=60,20                      # minutes kept before and after the frame's time
PRE=("RA","SN","DZ","UP","PL","GR","GS","SG","IC","PE")
TOK=re.compile(r"((?:VC|MI|PR|BC|DR|BL|SH|TS|FZ|RA|SN|DZ|UP|PL|GR|GS|SG|IC|PE)+)((?:[BE]\d{2}(?:\d{2})?)+)"); BE=re.compile(r"([BE])(\d{2,4})")
WX=re.compile(r"^(\+|-)?((?:MI|PR|BC|DR|BL|SH|TS|FZ|RA|SN|DZ|UP|PL|GR|GS|SG|IC|PE)+)$"); PG=re.compile(r" P(\d{4})\b")
def parts(t): return [t[i:i+2] for i in range(0,len(t),2)]
def kinds(t):
    """precipitation types in one code: 'FZRA' -> {'FZRA'}, 'TSRAGR' -> {'RA','GR'}; blowing or drifting snow isn't falling"""
    p=parts(t)
    if "BL" in p or "DR" in p: return set()
    return {("FZ" if "FZ" in p and k in("RA","DZ","UP") else "")+k for k in p if k in PRE}
def body(m): return m.split(" RMK")[0].split(" TEMPO")[0].split(" BECMG")[0]
def present(m):
    s=set(); inten=0; ts=False
    for w in body(m).split()[1:]:
        g=WX.match(w)
        if g:
            k=kinds(g.group(2)); s|=k; ts|="TS" in parts(g.group(2))
            if k: inten=max(inten,{"-":1,None:2,"+":3}[g.group(1)])
    return s,inten,ts
def absmin(rep,d):                    # 'B16' or 'B0316' in a report of time rep: the last such minute before it
    if len(d)==4: t=rep.replace(hour=int(d[:2])%24,minute=min(59,int(d[2:])))
    else: t=rep.replace(minute=min(59,int(d)))
    while t>rep: t-=dt.timedelta(hours=24 if len(d)==4 else 1)
    return t
def events(rep,m):
    r=m.split(" RMK",1)
    if len(r)<2: return
    for w in r[1].split():
        if not re.match(r"^(?:VC|MI|PR|BC|DR|BL|SH|TS|FZ|RA|SN|DZ|UP|PL|GR|GS|SG|IC|PE)+[BE]\d\d",w): continue
        for g in TOK.finditer(w):
            for k in kinds(g.group(1)):
                for b,d in BE.findall(g.group(2)): yield absmin(rep,d),k,b=="B"
def group(s):
    if not s: return "."
    if "GR" in s: return "h"
    if any(k.startswith("FZ") or k in("PL","PE") for k in s) or (s&{"RA"} and s&{"SN","SG"}): return "z"
    if s&{"SN","SG","IC","GS"}: return "s"
    if "RA" in s: return "r"
    return "d"                        # drizzle or 'unknown precipitation' only
def frame_truth(T):
    lo=T-dt.timedelta(minutes=BACK+75); hi=T+dt.timedelta(minutes=75); rows=collections.defaultdict(list); meta={}
    for r in csv.DictReader(io.StringIO(pull(lo,hi,("skyc1","skyl1","metar"),(1,3,4)))):
        s=r["station"]
        try: la,lo_,el=float(r["lat"]),float(r["lon"]),float(r["elevation"])
        except ValueError: continue
        if len(s)!=3 or not(24<la<49.6 and -125.5<lo_<-66): continue
        meta[s]=(la,lo_,el); rows[s].append((dt.datetime.strptime(r["valid"],"%Y-%m-%d %H:%M"),r["metar"],r["skyc1"]))
    out=[]; n=collections.Counter(); base=T.replace(second=0,microsecond=0); start=base-dt.timedelta(minutes=BACK); agree=[0,0,0,0]
    for s,R in rows.items():
        n["stations"]+=1; R.sort(key=lambda x:x[0]); reg=[x for x in R if "MADISHF" not in x[1]]; five=[x for x in R if "MADISHF" in x[1]]
        if not any(" AO2" in x[1] for x in reg): n["no rain sensor"]+=1; continue
        near=[x for x in reg if abs((x[0]-base).total_seconds())<=4500]
        if any("PWINO" in x[1] for x in near): n["sensor out"]+=1; continue
        if not[x for x in reg if x[0]>=base] or not [x for x in reg if x[0]<=base]: n["no report before or after"]+=1; continue
        ev=sorted({e for t,m,_ in reg for e in events(t,m)}); body_=[(t,present(m)) for t,m,_ in reg]
        line=""; i=0
        for k in range(BACK+AHEAD+1):
            m=start+dt.timedelta(minutes=k); prev=[b for b in body_ if b[0]<=m]
            if not prev or (m-prev[-1][0]).total_seconds()>4500 or not any(b[0]>=m for b in body_): line+="?"; continue
            st=set(prev[-1][1][0])
            for t,kd,on in ev:
                if prev[-1][0]<t<=m: (st.add if on else st.discard)(kd)
            line+=group(st)
        # its own 5-minute reports, not used above: do they say the same?
        c=[x for x in five if abs((x[0]-T).total_seconds())<=150]; five_w=None
        if c:
            w=bool(present(min(c,key=lambda x:abs((x[0]-T).total_seconds()))[1])[0]); five_w=int(w); a=line[BACK]
            if a!="?": agree[(a!=".")*2+w]+=1
        near=min(R,key=lambda x:abs((x[0]-T).total_seconds())); st,inten,ts=present(near[1]); gap=abs((near[0]-T).total_seconds())
        # rain in the gauge from 5 min before to 10 min after (the P group counts from the hourly report on)
        rate=None; fv=[x for x in R if base-dt.timedelta(minutes=12)<=x[0]<=base+dt.timedelta(minutes=16)]
        if len(five)>=8:
            P=lambda m:int(PG.search(m).group(1)) if PG.search(m) else 0
            seq=[(t,P(m)) for t,m,_ in R]; tot=0
            for (t0,p0),(t1,p1) in zip(seq,seq[1:]):
                if t0>=base-dt.timedelta(minutes=6) and t1<=base+dt.timedelta(minutes=11) and p1!=p0: tot+=p1-p0 if p1>p0 else p1
            rate=round(tot*.254*60/15,2)
        clear=all(x[2]=="CLR" for x in R if abs((x[0]-T).total_seconds())<=1200) and any(abs((x[0]-T).total_seconds())<=1200 for x in R)
        out.append(dict(id=s,lat=meta[s][0],lon=meta[s][1],elev=meta[s][2],line=line,five=five_w,inten=inten if gap<=420 and st else 0,ts=int(ts and gap<=900),rate=rate,clear=int(clear and line[BACK]=="."))); n["used"]+=1
    return dict(time=T.strftime("%Y-%m-%dT%H:%M:%SZ"),back=BACK,ahead=AHEAD,counts=dict(n),agree=dict(both_dry=agree[0],only5=agree[1],only_minutes=agree[2],both_wet=agree[3]),stations=out)
def reports(T):                       # storm reports of hail and tornadoes near the time
    import urllib.request
    a,b=T-dt.timedelta(minutes=15),T+dt.timedelta(minutes=15); u=f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/lsr.py?sts={a:%Y-%m-%dT%H:%MZ}&ets={b:%Y-%m-%dT%H:%MZ}&fmt=csv"
    r=[]
    for k in range(5):
        try: txt=urllib.request.urlopen(u,timeout=60).read().decode("utf8","replace"); break
        except OSError:
            if k==4: raise
            time.sleep(4*(k+1))
    for x in csv.DictReader(io.StringIO(txt)):
        if x["TYPETEXT"] in("HAIL","TORNADO"):
            try: r.append(dict(time=dt.datetime.strptime(x["VALID"],"%Y%m%d%H%M").strftime("%Y-%m-%dT%H:%MZ"),lat=float(x["LAT"]),lon=float(x["LON"]),what=x["TYPETEXT"].lower(),inch=float(x["MAG"]) if x["MAG"] not in("None","") else None,source=x["SOURCE"],place=x["CITY"]+", "+x["STATE"]))
            except ValueError: pass
    return r
if __name__=="__main__":
    F=json.load(open(HERE+"/../frames.json"))["frames"]; os.makedirs(OUT,exist_ok=True)
    for f in F:
        if len(sys.argv)>1 and f["id"] not in sys.argv[1:]: continue
        p=OUT+f["id"]+".json.gz"
        if len(sys.argv)==1 and os.path.exists(p): continue
        T=dt.datetime.strptime(f["time"],"%Y-%m-%dT%H:%M:%SZ"); o=frame_truth(T); o["storm_reports"]=reports(T); gzip.open(p,"wt").write(json.dumps(o,separators=(",",":")))
        c=collections.Counter(s["line"][BACK] for s in o["stations"]); print(f["id"],o["counts"],"now:",dict(c),"5-min check",o["agree"],"clear",sum(s["clear"] for s in o["stations"]),"rate",sum(1 for s in o["stations"] if s["rate"]),"storm reports",len(o["storm_reports"]),flush=True); time.sleep(1)
