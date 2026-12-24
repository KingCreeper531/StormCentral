"""Hail and tornado hours picked from storm reports alone (no radar looked at). Seeded draw; practice and exam never share a day."""
import json,random,collections,datetime as dt
R=json.load(open("../data/lsr.json")); random.seed(20261223)
P=[(dt.datetime.strptime(r[0],"%Y%m%d%H%M"),r) for r in R]
W,H=3.4,2.8                                  # box in degrees, about 300 x 310 km
def boxes(kind,least,big):
    by=collections.defaultdict(list)
    for t,r in P:
        if r[3]==kind and (kind!="HAIL" or (r[4] or 0)>=.75) and r[1]<49 : by[t.replace(minute=0)].append(r)
    out=[]
    for h,v in by.items():
        if len(v)<least: continue
        best=max(v,key=lambda c:sum(abs(x[1]-c[1])<H/2 and abs(x[2]-c[2])<W/2 for x in v)); I=[x for x in v if abs(x[1]-best[1])<H/2 and abs(x[2]-best[2])<W/2]
        if len(I)>=least and (big is None or sum((x[4] or 0)>=1.5 for x in I)>=big): out.append((h,round((min(x[1] for x in I)+max(x[1] for x in I))/2,2),round((min(x[2] for x in I)+max(x[2] for x in I))/2,2),len(I)))
    return out
def region(la,lo): return "north plains" if lo<-96.5 and la>=40 else "south plains" if lo<-96.5 and lo>-104 else "west" if lo<=-104 else "midwest" if la>=37 and lo<-80.5 else "south" if la<37 else "east"
def draw(c,n,used,most):
    random.shuffle(c); got=[]; cnt=collections.Counter()
    for h,la,lo,k in c:
        d=(h-dt.timedelta(hours=12)).date()
        if any(abs((d-u).days)<2 for u in used) or cnt[region(la,lo)]>=most: continue
        got.append(dict(id=f"{h:%y%m%d%H}",hour=h.strftime("%Y-%m-%dT%H:00Z"),lat=la,lon=lo,reports=k,region=region(la,lo))); used.append(d); cnt[region(la,lo)]+=1
        if len(got)==n: break
    return got
used=[]; h=boxes("HAIL",15,None); t=boxes("TORNADO",5,None); print("candidate hours: hail",len(h),"tornado",len(t))
hail=draw(h,24,used,6); tor=draw(t,16,used,5)
for i,x in enumerate(hail): x["set"]="practice" if i%2==0 else "exam"; x["kind"]="hail"
for i,x in enumerate(tor): x["set"]="practice" if i%2==0 else "exam"; x["kind"]="tornado"
C=hail+tor
for x in C:
    a=dt.datetime.strptime(x["hour"],"%Y-%m-%dT%H:00Z"); b=a+dt.timedelta(hours=1)
    x["box"]=[round(x["lat"]+H/2,2),round(x["lon"]-W/2,2),H,W]
    x["hail"]=[[r[0],r[1],r[2],r[4],r[5]] for t,r in P if a<=t<b and r[3]=="HAIL" and r[4] and abs(r[1]-x["lat"])<=H/2 and abs(r[2]-x["lon"])<=W/2]
    x["tor"]=[[r[0],r[1],r[2],r[5]] for t,r in P if a<=t<b and r[3]=="TORNADO" and abs(r[1]-x["lat"])<=H/2 and abs(r[2]-x["lon"])<=W/2]
json.dump(C,open("../data/cases.json","w"))
for x in sorted(C,key=lambda x:(x["kind"],x["set"],x["id"])): print(x["kind"][:4],x["set"][:4],x["id"],x["region"],x["lat"],x["lon"],"hail",len(x["hail"]),"tor",len(x["tor"]))
