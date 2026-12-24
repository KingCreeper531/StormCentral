# How much rain and snow stations reported on candidate days (only station reports are looked at, never a radar map).
import sys,urllib.request,urllib.parse,csv,io,collections,datetime as dt,time
U="https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?"
def pull(t0,t1,data=("wxcodes",),types=(3,),latlon=True):
    q=[("data",d) for d in data]+[("report_type",str(k)) for k in types]+[("year1",t0.year),("month1",t0.month),("day1",t0.day),("hour1",t0.hour),("minute1",t0.minute),("year2",t1.year),("month2",t1.month),("day2",t1.day),("hour2",t1.hour),("minute2",t1.minute),("tz","Etc/UTC"),("format","onlycomma"),("latlon","yes" if latlon else "no"),("elev","yes")]
    for k in range(4):
        try:
            with urllib.request.urlopen(U+urllib.parse.urlencode(q),timeout=100) as r: return r.read().decode("utf8","replace")
        except Exception as e:
            err=e; time.sleep(5*(k+1))
    raise err
if __name__=="__main__":
    for a in sys.argv[1:]:
        for h in (a.split(":")[1].split(",")):
            t=dt.datetime.strptime(a.split(":")[0]+h,"%Y-%m-%d%H"); s=pull(t,t+dt.timedelta(minutes=59)); c=collections.Counter(); seen=set()
            for r in csv.DictReader(io.StringIO(s)):
                if r["station"] in seen or len(r["station"])!=3: continue
                la,lo=float(r["lat"]),float(r["lon"])
                if not(24<la<50 and -125.5<lo<-66): continue
                seen.add(r["station"]); w=r["wxcodes"]; k="SN" if "SN" in w else "RA" if "RA" in w and "FZ" not in w else "ice" if ("FZ" in w and "FZFG" not in w) or "PL" in w else "UP/DZ" if "UP" in w or "DZ" in w else "dry"
                reg="W" if lo<-104 else "C" if lo<-87 else "E"; c[reg+" "+k]+=1
            print(a.split(":")[0],h+"Z",{k:c[k] for k in sorted(c)},flush=True); time.sleep(1)
