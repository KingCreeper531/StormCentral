from an import R,ci,C
N=[r for r in R if r["th"]<20 and not r["al"]]; import calendar
for lo,hi in((50,60),(50,99),(60,99)):
    for s in"AB": q=[r for r in N if r["s"]==s and lo<=r["f"]<hi]; print(lo,hi,s,len(q),"days",len({r['d'] for r in q}),*[f">={t} {ci(q,lambda r:r['o']>=t-.6)}" for t in(35,40,45,50,58)])
print("measured, by what was forecast (no thunder forecast, alerts in)")
for t in(40,50,58):
    q=[r for r in R if r["th"]<20 and r["o"]>=t-.6]; print(t,len(q),*[f"forecast>={f} {ci(q,lambda r:r['f']>=f)}" for f in(35,40,45,50,55)],"alert",ci(q,lambda r:bool(r["al"])))
# how often it would stand, per place and year, seasons weighted
W=[r for r in N]; cold=lambda r:int(r["d"][5:7]) in(10,11,12,1,2,3,4,5); nd={c:len({r["d"] for r in R if cold(r)==c}) for c in(True,False)}
P=C.defaultdict(float)
for r in N:
    if r["f"]>=50: P[r["sid"]]+=(243 if cold(r) else 122)/nd[cold(r)]
v=sorted((P.get(s,0) for s in {r["sid"] for r in R})); print("days a year with the sentence: median",v[len(v)//2],"mean",round(sum(v)/len(v),1),"1 in 10 over",round(v[-len(v)//10],1),"most",sorted(((round(x),s) for s,x in P.items()),reverse=True)[:8])
q=[r for r in N if r["f"]>=50]; print("cold months",sum(map(cold,q)),len(q)); 
for nm,f in(("west of 104W/mountains",{"MT","WY","CO","NM","ID","UT","NV","AZ","CA","OR","WA"}),):
    for s in(True,False): x=[r for r in q if (r["st"] in f)==s]; print("west" if s else "east",len(x),*[f">={t} {ci(x,lambda r:r['o']>=t-.6)}" for t in(40,45,50)])
print("Blend alone 50 to 55:",*[f">={t} {ci([r for r in N if 50<=r['n']<55],lambda r:r['o']>=t-.6)}" for t in(40,50)],"| v5 days (Nov 2026 on), figure 50+:",*[f">={t} {ci([r for r in q if r['d']>='2026-11'],lambda r:r['o']>=t-.6)}" for t in(40,50)],len([r for r in q if r['d']>='2026-11']))
bad=C.Counter(r["sid"] for r in q if r["o"]<35); print("worst places",bad.most_common(8))
for t0,t1 in((20,40),(40,101)): x=[r for r in R if t0<=r["th"]<t1 and not r["al"] and r["f"]>=50]; print("thunder chance",t0,t1,len(x),*[f">={t} {ci(x,lambda r:r['o']>=t-.6)}" for t in(40,50)])
