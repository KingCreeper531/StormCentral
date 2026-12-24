"""Points of a moment: stations, places in clear dry weather, places that always echo. python3 pts.py id... -> pts/<id>.in.json + pts/<id>.npz (truth)"""
import sys,json,gzip,numpy as np
KM=lambda a,b,A,B:12742*np.arcsin(np.sqrt(np.sin(np.radians(A-a)/2)**2+np.cos(np.radians(a))*np.cos(np.radians(A))*np.sin(np.radians(B-b)/2)**2))
FARM=json.load(open("data/farm.json"))
def dryclear(t,la,lo):
    """dry and clear for sure: 3 stations and more within 100 km, the nearest within 60, all of them clear and dry all the time"""
    S=t["stations"]; sla,slo=np.array([s["lat"] for s in S]),np.array([s["lon"] for s in S]); d=np.array([set(s["line"])<={".","?"} and s["clear"]==1 for s in S]); cnt=np.zeros(len(la),int); bad=np.zeros(len(la),bool); near=np.full(len(la),1e9)
    for a,b,x in zip(sla,slo,d): k=KM(a,b,la,lo); m=k<=100; cnt+=m; bad|=m&(not x); near=np.minimum(near,k)
    return (cnt>=3)&~bad&(near<=60)
def dryish(t,la,lo):
    """no rain within 75 km in the hour around, clouds or not"""
    S=t["stations"]; bad=np.zeros(len(la),bool); near=np.full(len(la),1e9)
    for s in S:
        k=KM(s["lat"],s["lon"],la,lo); near=np.minimum(near,k)
        if set(s["line"])-{".","?"}: bad|=k<=75
    return ~bad&(near<=60)
if __name__=="__main__":
    for i in sys.argv[1:]:
        t=json.load(gzip.open(f"truth/{i}.json.gz")); S=[s for s in t["stations"] if s["line"][t["back"]+10]!="?"]; la=np.array([s["lat"] for s in S]); lo=np.array([s["lon"] for s in S]); code=[s["line"][t["back"]+10] for s in S]
        gla,glo=np.meshgrid(np.arange(25.2,49.,.2),np.arange(-124.4,-67,.2)); gla,glo=gla.ravel(),glo.ravel(); j=np.flatnonzero(dryclear(t,gla,glo)); r=np.random.default_rng(1); j=r.choice(j,min(1500,len(j)),replace=False); fla=np.array([f[0] for f in FARM]); flo=np.array([f[1] for f in FARM])
        LA=np.r_[la,gla[j],fla]; LO=np.r_[lo,glo[j],flo]; kind=np.r_[np.zeros(len(la)),np.ones(len(j)),np.full(len(fla),2)].astype(np.int8)
        ok=np.r_[np.ones(len(la)+len(j),bool),dryish(t,fla,flo)]; wet=np.r_[[c!="." for c in code],np.zeros(len(j)+len(fla),bool)].astype(bool)
        json.dump([[float(a),float(b)] for a,b in zip(LA,LO)],open(f"pts/{i}.in.json","w")); np.savez(f"pts/{i}.npz",la=LA,lo=LO,kind=kind,dry=ok,wet=wet,code=np.r_[code,["."]*(len(j)+len(fla))],inten=np.r_[[s["inten"] for s in S],np.zeros(len(j)+len(fla))],clear=np.r_[[s["clear"] for s in S],np.zeros(len(j)+len(fla))])
