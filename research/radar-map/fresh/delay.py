"""Where our own seconds go: scan began -> finished file in the store -> classes in the store -> our piece written. python3 delay.py HH HH (UTC hours, today)"""
import sys,os,json,datetime as dt,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../t"); from s3 import *; from concurrent.futures import ThreadPoolExecutor
E=dt.datetime(1970,1,1); sec=lambda d:(d-E).total_seconds(); P={}
for l in open(H+"/rec/ours2.jsonl"):
    r=json.loads(l)
    if r[0] in("list","fail"): continue
    s,f=r[0].split("/"); t=int(f.split("-")[0])/1000; P.setdefault(s,{}); P[s][t]=min(P[s].get(t,9e18),r[1])
hrs=sys.argv[1:]
def one(s):
    o={}
    for p in("N0B","N0H"):
        for h in hrs:
            for k,m,z in ls(L3,f"{s}_{p}_2026_12_23_{h}"): o.setdefault(sec(ktime(k)),{})[p]=sec(m)
    return s,o
with ThreadPoolExecutor(6) as ex: L=dict(ex.map(one,sorted(P)))
t0=min(min(x.values()) for x in P.values())+400; R=[]
for s,o in L.items():
    for t,x in o.items():
        if "N0B" in x and "N0H" in x and t in P[s] and x["N0B"]>t0: R.append((x["N0B"]-t,x["N0H"]-x["N0B"],P[s][t]-x["N0B"],P[s][t]-max(x.values()),P[s][t]-t))
R=np.array(R); print(len(R),"scans of",len(L),"radars")
for i,n in enumerate(["scan began -> file in store","file -> classes in store","file -> our piece","last of both -> our piece","scan began -> our piece"]): print(f"{n:32s} 10/50/90%%: %.0f / %.0f / %.0f s, average %.0f"%(*np.percentile(R[:,i],[10,50,90]),R[:,i].mean()))
json.dump(R.tolist(),open(H+"/delay.json","w"))
