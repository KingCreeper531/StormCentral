import sys; sys.path.insert(0,"code"); from net import *; import csv,io,threading
L_=threading.Lock(); LAST=[0.]; import hashlib,os; os.makedirs("data/iem",exist_ok=True)
def pull(t0,t1,data,types=(3,),stations=()):
    q=[("station",s) for s in stations]+[("data",d) for d in data]+[("report_type",str(k)) for k in types]+[("year1",t0.year),("month1",t0.month),("day1",t0.day),("hour1",t0.hour),("minute1",t0.minute),("year2",t1.year),("month2",t1.month),("day2",t1.day),("hour2",t1.hour),("minute2",t1.minute),("tz","Etc/UTC"),("format","onlycomma"),("latlon","yes"),("elev","yes")]
    u="https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?"+urllib.parse.urlencode(q); f="data/iem/"+hashlib.sha1(u.encode()).hexdigest()
    if os.path.exists(f): b=open(f,"rb").read()
    else:
        with L_:
            for k in range(60):
                time.sleep(max(0,LAST[0]+1.2-time.time())); 
                try:
                    r=H.request("GET",u,retries=False); LAST[0]=time.time()
                    if r.status==200: break
                except urllib3.exceptions.HTTPError: LAST[0]=time.time()
                time.sleep(5)
            else: raise RuntimeError(r.status)
        b=r.data; open(f,"wb").write(b)
    return csv.DictReader(io.StringIO(b.decode("utf8","replace")))
P=("RA","SN","DZ","UP","PL","GS")
def region(lo): return "W" if lo<-104 else "M" if lo<-88 else "E"
def wet_share(h):
    """share of stations with rain or snow in an hour, by region. Station reports only."""
    s={}
    for r in pull(h,h+dt.timedelta(minutes=59),("wxcodes",)):
        try: la,lo=float(r["lat"]),float(r["lon"])
        except ValueError: continue
        if len(r["station"])!=3 or not(24<la<49.6 and -125.5<lo<-66): continue
        w=any(p in r["wxcodes"] for p in P) and "VC" not in r["wxcodes"]; s[r["station"]]=(region(lo),w or s.get(r["station"],(0,False))[1])
    o={}
    for g in "WME": a=[w for x,w in s.values() if x==g]; o[g]=(sum(a),len(a))
    a=[w for _,w in s.values()]; o["all"]=(sum(a),len(a)); return o
