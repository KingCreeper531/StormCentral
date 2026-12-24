"""Is everything there? By RULES-WINTER.md, before any map is made. python3 code/complete.py <set.json> [file for those left out]"""
import sys,json,gzip,os
big=lambda p:os.path.exists(p) and os.path.getsize(p)>=10000
bad=[]
for f in json.load(open(sys.argv[1]))["frames"]:
    i=f["id"]; w=[]
    try: L=json.load(open(f"raw/{i}/list.json"))
    except OSError: L=dict(radars={},hrrr=None)
    N=L.get("noaa") or {}; n=sum(1 for r in L["radars"].values() if r)
    for k in("base","hsr"):
        if not os.path.exists(f"raw/{i}/{k}.gz") or os.path.getsize(f"raw/{i}/{k}.gz")<10000: w.append(f"NOAA's {k} map isn't there")
        elif not 0<=N.get(k,1e9)<=900: w.append(f"NOAA's {k} map is {N.get(k)} s old")
    if n<100: w.append(f"{n} radars")
    if not L.get("hrrr") or any(not big(f"raw/{i}/hrrr_{k}{q}") for k in("rain","column","low") for q in(0,1)): w.append("no forecast")
    if not big(f"raw/{i}/hrrr_zero2"): w.append("no 0 degree level")
    t=f"truth/{i}.json.gz"; s=json.load(gzip.open(t)) if os.path.exists(t) else dict(stations=[],back=60); m=sum(x["line"][s["back"]+10]!="?" for x in s["stations"])
    if m<1500: w.append(f"{m} stations")
    try: json.load(open(f"data/sbw/{i}.json"))["features"]
    except Exception: w.append("no list of warnings")
    print(i,f.get("kind"),n,"radars",m,"stations",N,"; ".join(w) or "complete"); w and bad.append(i+" "+"; ".join(w))
print(len(bad),"left out")
if len(sys.argv)>2:
    old=open(sys.argv[2]).read().split("\n") if os.path.exists(sys.argv[2]) else []; have={l.split()[0] for l in old if l}
    open(sys.argv[2],"a").write("".join(b+"\n" for b in bad if b.split()[0] not in have))
