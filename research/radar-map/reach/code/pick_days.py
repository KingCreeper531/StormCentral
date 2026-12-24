"""Days when it rained or snowed at stations far from every radar or in the mountains. Only gauges and station reports, never a radar map."""
import json,gzip,csv,io,urllib.request,urllib.parse,collections,time,sys
S=json.load(gzip.open('../../stick/places.json.gz')); far={k for k,v in S.items() if v['radar_km']>170}; mt={k for k,v in S.items() if v['relief']>=500 and v['lon']<-104}
W=sorted(far|mt); st="MT ID WA OR CA NV UT AZ NM CO WY ND SD MN WI MI TX NE KS OK LA MO".split(); D=collections.defaultdict(lambda:[0,0]); n=0
for s,(a,b) in [(s,w) for s in st for w in (((2024,12,1),(2025,11,30)),((2025,12,1),(2026,11,30)))]:
    q=[("network",s+"_ASOS"),("year1",a[0]),("month1",a[1]),("day1",a[2]),("year2",b[0]),("month2",b[1]),("day2",b[2]),("var","precip_in"),("na","blank"),("format","csv")]
    u="https://mesonet.agron.iastate.edu/cgi-bin/request/daily.py?"+urllib.parse.urlencode(q)+"&stations=_ALL"
    for w in (5,30,60):
        time.sleep(w)
        try: t=urllib.request.urlopen(u,timeout=110).read().decode("utf8","replace"); break
        except Exception as e: t=""; print(s,e,flush=True)
    if not t: continue
    k=0
    for r in csv.DictReader(io.StringIO(t)):
        if r.get("station") in far or r.get("station") in mt:
            try: p=float(r["precip_in"])
            except (ValueError,TypeError,KeyError): continue
            k+=1
            if p>=.05: D[r["day"]][0]+=r["station"] in far; D[r["day"]][1]+=r["station"] in mt
    n+=k; print(s,len(t)//1000,"kB",k,flush=True); time.sleep(1)
json.dump(D,open("../data/days.json","w")); b=sorted(D.items(),key=lambda x:-x[1][0]-.6*x[1][1]); print(n,b[:60])
