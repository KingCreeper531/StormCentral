"""Which hours to test at airport radars? Every 5th day since Mar 1, 2026 (not the exam's days), every airport radar: size of its scan files by hour (much echo = big file). No map and no score is looked at."""
import sys,os,json,re,datetime as dt
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../t"); from s3 import *; from concurrent.futures import ThreadPoolExecutor
exam={f["time"][:10] for f in json.load(open(H+"/../stick/frames.json"))["frames"] if f["set"]=="exam"}
T="BOS BWI CLT CMH CVG DAL DAY DCA DEN DFW DTW EWR FLL HOU IAD IAH IDS JFK LAS LVE MCI MCO MDW MEM MIA MKE MSP OKC ORD PBI PHL PHX PIT RDU SDF SLC TPA TUL ATL BNA MSY STL TBWI TUL RDU".split(); T=[t for t in dict.fromkeys(T) if len(t)==3]
D=[dt.date(2026,3,1)+dt.timedelta(days=5*i) for i in range(60)]; D=[d for d in D if d<=dt.date(2026,12,20) and not any(abs((d-dt.date.fromisoformat(e)).days)<=1 for e in exam)]
def one(a):
    t,d=a; r=ls(L3,f"{t}_TZ0_{d:%Y_%m_%d}_"); h={}
    for k,m,s in r: h.setdefault(int(k.split("_")[5]),[]).append(s)
    return t,str(d),{x:[len(v),sorted(v)[len(v)//2]] for x,v in h.items()}
J=[(t,d) for d in D for t in T]; print(len(J),"lists",flush=True)
with ThreadPoolExecutor(8) as ex: R=list(ex.map(one,J))
json.dump(R,open(H+"/pick.json","w")); print("done",sum(bool(r[2]) for r in R))
