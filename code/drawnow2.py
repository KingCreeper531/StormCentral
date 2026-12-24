import sys,json,random; sys.path.insert(0,"code"); from iem import *
A="BOS BWI CLT CMH DAL DAY DCA DEN DFW DTW EWR FLL HOU IAD IAH JFK LAS MCI MCO MDW MEM MIA MKE MSP OKC ORD PBI PHL PHX PIT RDU SDF SLC TPA TUL ADW BNA ICT MSY STL".split(); T={"ICT":"ICH"}
used={f["time"][:10] for f in json.load(open("data/now.json"))}|{"2024-09-2%d"%d for d in(5,6,7,8,9)}; H=set()
for r in pull(dt.datetime(2024,3,1),dt.datetime(2024,11,30),("wxcodes",),(3,4),A):
    for w in r["wxcodes"].split():
        if w.lstrip("+").startswith("TSRA") and r["valid"][:10] not in used: H.add((r["station"],r["valid"][:13]))
r=random.Random(100); H=sorted(H); print(len(H),"hours with thunder and rain"); r.shuffle(H); F=[]; D=set()
for s,h in H:
    if h[:10] in D: continue
    D.add(h[:10]); F.append(dict(airport=T.get(s,s),time=h[:10]+"T"+h[11:]+":00:00Z"))
    if len(F)==40: break
json.dump(F,open("data/now2.json","w"),indent=1); m=json.load(open("../pic/moments.json")); m["present_second_2"]=[dict(airport=f["airport"],hour=f["time"]) for f in F]; json.dump(m,open("../pic/moments.json","w"),indent=1); print(F[:5])
