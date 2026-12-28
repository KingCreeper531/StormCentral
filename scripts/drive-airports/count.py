"""The count README.md describes: python3 count.py <folder with days.json and a mYYYY-MM-DD.csv for each day>

The files are the Iowa Environmental Mesonet's (cgi-bin/request/asos.py: tmpf, vsby, wxcodes, with latitude, longitude and
elevation, report types 3 and 4). Needs numpy."""
import csv,json,re,sys,numpy as np
from collections import defaultdict
KM=[0,10,25,40,60];MIN=[(0,20),(20,40),(40,60),(60,90),(90,120)]
FALL=re.compile(r"(DZ|RA|SN|SG|IC|PL|GR|GS|UP)")
def read(f):
    st=defaultdict(list);at={}
    for r in csv.DictReader(open(f)):
        try: la,lo,el=float(r["lat"]),float(r["lon"]),float(r["elevation"])
        except ValueError: continue
        if not(24<la<49.6 and -125<lo<-66.5): continue
        t=int(r["valid"][11:13])*60+int(r["valid"][14:16]);v=float(r["vsby"]) if r["vsby"] else 99;c=float(r["tmpf"]) if r["tmpf"] else 99
        w=[x for x in r["wxcodes"].split() if not x.startswith("VC") and not re.match(r"[-+]?(BL|DR)",x) and FALL.search(x)]
        frz=any("FZ" in x for x in w);sn=[x for x in w if "SN" in x and "FZ" not in x]
        bad=any(not x.startswith("-") for x in sn)
        st[r["station"]].append((t,frz,frz or any("PL" in x for x in w) or (c<=32 and any(re.search("RA|DZ|UP",x) for x in w)),bool(sn) and not bad,bad,bool(sn) and (bad or v<=.5)))
        at[r["station"]]=(la,lo,el)
    return st,at
FRZ,ICE,LIGHT,HARD,BAD=1,2,3,4,5
def day(f):
    st,at=read(f);ids=sorted(st);P=np.radians(np.array([at[i][:2] for i in ids]));E=np.array([at[i][2] for i in ids])
    R=[np.array(sorted(st[i]),float) for i in ids];out=defaultdict(lambda:np.zeros((4,5,2)));caught=np.zeros((4,2))
    def near(i):
        h=np.sin((P[:,0]-P[i,0])/2)**2+np.cos(P[:,0])*np.cos(P[i,0])*np.sin((P[:,1]-P[i,1])/2)**2;d=12742*np.arcsin(np.sqrt(h))
        return [(j,d[j]) for j in np.nonzero((d<60)&(np.abs(E-E[i])<=500))[0] if j!=i and d[j]>.5]
    for i,r in enumerate(R):
        if not(r[:,FRZ:HARD+1].any() or r[:,ICE].any()): continue
        N=near(i)
        for q,said,true in(("ice",FRZ,ICE),("light snow",LIGHT,BAD),("other snow",HARD,BAD)):
            T=r[r[:,said]>0,0]
            if not len(T): continue
            for j,d in N:
                b=R[j];k=int(np.searchsorted(KM,d,"right"))-1
                for m,(x,y) in enumerate(MIN):
                    s=T+(x+y)/2;s=s[s<1440];n=np.searchsorted(b[:,0],s);lo,hi=np.maximum(n-1,0),np.minimum(n,len(b)-1)
                    e=np.where(np.abs(b[lo,0]-s)<=np.abs(b[hi,0]-s),lo,hi);ok=np.abs(b[e,0]-s)<=15
                    out[q][k,m]+=(b[e[ok],true].sum(),ok.sum())
        # Of all times with ice here: was there a report of it from another airport within the hour before?
        T=r[r[:,ICE]>0,0]
        for t in T[T>=60]:
            best=min((d for j,d in N if ((R[j][:,FRZ]>0)&(R[j][:,0]>t-60)&(R[j][:,0]<=t)).any()),default=99)
            for k in range(4): caught[k]+=(best<KM[k+1],1)
    return dict(out),caught
if __name__=="__main__":
    import os;from multiprocessing import Pool
    D=sys.argv[1];days=json.load(open(f"{D}/days.json"));job=[(int(y),k,x) for y,v in days.items() for k in("ice","snow") for x in v[k]]
    missing=[x for *_,x in job if not os.path.exists(f"{D}/m{x}.csv")];print(len(job),"days, missing:",missing)
    job=[j for j in job if j[2] not in missing]
    with Pool(4) as p: got=p.map(day,[f"{D}/m{x}.csv" for *_,x in job],chunksize=1)
    def table(q,kinds,years):
        s=np.zeros((4,5,2));c=np.zeros((4,2))
        for(y,k,_),(o,g) in zip(job,got):
            if k in kinds and y in years: s+=o.get(q,np.zeros((4,5,2)));c+=g
        return s,c
    for q,kinds in(("ice",("ice",)),("other snow",("ice","snow")),("light snow",("snow",)),("light snow",("ice","snow"))):
        for name,years in(("2012-16, deciding",range(2012,2017)),("2017-21",range(2017,2022)),("all",range(2012,2022))):
            s,c=table(q,kinds,years);print(f"\n{q}, days for {'+'.join(kinds)}, {name}:  minutes "+"  ".join(f"{a}-{b}" for a,b in MIN)+"   within the hour")
            for k in range(4):
                h=s[k,:3].sum(0);print(f"  {KM[k]:>2}-{KM[k+1]} km  "+"  ".join(f"{100*a/max(n,1):3.0f}% ({int(n)})" for a,n in s[k])+f"   {100*h[0]/max(h[1],1):.1f}%")
            for far in (1,2,3): t=s[:far].sum(0);print(f"  up to {KM[far]} km  "+"  ".join(f"{100*a/max(n,1):4.1f}% ({int(n)})" for a,n in t))
            if q=="ice": print("  ice somewhere, reported by another airport within the hour before, up to "+", ".join(f"{KM[k+1]} km {100*c[k,0]/max(c[k,1],1):.0f}%" for k in range(4))+f" (of {int(c[0,1])})")
