"""How much each file kind weighs over a day for all radars: every 3rd radar, 4 hours of 4 different days, counted from the bucket's own list."""
import sys,os,json,collections; H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../../t")
from s3 import ls,L3; from concurrent.futures import ThreadPoolExecutor
R=[r[0][1:] for r in json.load(open(H+"/../../stick/radars.json"))]; P=("N0B","N0H","N0C","EET","NAB","NAH","N1B","N1H","NBB","N2B","N3B"); HR=("2026_04_05_15","2026_12_23_18","2026_07_28_08","2026_01_20_22"); J=[(c,p,h) for c in R[::3] for p in P for h in HR]
with ThreadPoolExecutor(12) as ex: Q=list(ex.map(lambda j:ls(L3,"_".join(j)),J))
n=collections.Counter(); b=collections.Counter()
for j,q in zip(J,Q): n[j[1]]+=len(q); b[j[1]]+=sum(x[2] for x in q)
f=len(R)/len(R[::3])/len(HR); o={p:dict(files_per_hour_all=round(n[p]*f),kB=round(b[p]/n[p]/1e3,1),GB_day=round(b[p]*f*24/1e9,2)) for p in P}
for p,v in o.items(): print(p,v)
json.dump(o,open(H+"/../data/traffic.json","w"))
