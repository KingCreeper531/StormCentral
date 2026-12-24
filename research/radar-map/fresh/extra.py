"""What do the extra low scans in storms bring? Average age of the newest finished low scan, with all of them and with only the first of each volume. python3 extra.py"""
import json,numpy as np
O=json.load(open("chunks.json")); R=[]
for c,o in O.items():
    lo=[x for x in o["pieces"] if x["el"]<.7 and not x["vel"]]; nb=sorted((x[1],x[2]) for x in o["l3"] if x[0]=="N0B"); sw={}
    for x in lo: sw.setdefault((x["vol"],x["cut"]),[]).append(x["t0"])
    A=[]
    for (v,cut),t in sw.items():
        f=[p for s,p in nb if abs(s-min(t))<8]
        if f: A.append((v,min(t),f[0]))
    first=[min((x for x in A if x[0]==v),key=lambda x:x[1]) for v in {x[0] for x in A}]; 
    if len(first)<3: continue
    a=max(min(x[2] for x in first),min(x[2] for x in A)); b=max(x[1] for x in A); T=np.arange(a+1,b,5.); age=lambda L:float(np.mean([t-11-max(x[1] for x in L if x[2]<=t) for t in T])); n=len(A)/len(first); R.append((c,n,age(first),age(A))); print(c,"low scans a volume %.1f | average age s: only the first %.0f, all %.0f"%(n,*R[-1][2:]))
for n,k in(("3 and more low scans a volume",lambda x:x[1]>=2.5),("about 2",lambda x:1.5<=x[1]<2.5),("1",lambda x:x[1]<1.5)): q=[x for x in R if k(x)]; print(n,len(q),"radars: only the first %.1f min, all %.1f min"%tuple(np.mean([x[2:] for x in q],0)/60) if q else "")
