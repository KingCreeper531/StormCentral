"""What do the pieces still being scanned bring? For every radar and every tenth of the circle: age of the newest low look that could be read, every 5 s, averaged. python3 gain.py"""
import json,numpy as np
O=json.load(open("chunks.json")); res=[]
for c,o in O.items():
    lo=[x for x in o["pieces"] if x["el"]<.7]; nb=sorted((x[1],x[2]) for x in o["l3"] if x[0]=="N0B")
    if not lo or not nb: continue
    vols=sorted({x["vol"] for x in lo},key=lambda v:min(x["t0"] for x in lo if x["vol"]==v)); a=min(x["t0"] for x in lo); b=max(x["t1"] for x in lo)
    # looks: for every bearing (36) list of (beam time, readable from) for each way
    W={"finished scan":[],"pieces, first pass":[],"pieces, both passes":[]}; T=np.arange(a+400,b-5,5.)
    if len(T)<100: continue
    sw={}
    for x in lo: sw.setdefault((x["vol"],x["cut"]),[]).append(x)
    ages={k:[] for k in W}; d1=[];d2=[]
    for az in range(5,360,10):
        L={k:[] for k in W}
        for (v,cut),q in sw.items():
            for x in q:
                w=(x["az1"]-x["az0"])%360; u=(az-x["az0"])%360
                if u>w+.5: continue
                t=x["t0"]+(x["t1"]-x["t0"])*min(1,u/max(w,1)); 
                if not x["vel"]:
                    L["pieces, first pass"].append((t,x["put"])); f=[p for s,p in nb if abs(s-min(y["t0"] for y in q))<8]
                    if f: L["finished scan"].append((t,f[0])); d1.append(f[0]-t); d2.append(x["put"]-t)
                L["pieces, both passes"].append((t,x["put"]))
        for k in W:
            z=np.array(L[k]); 
            if len(z)<2: continue
            ages[k].append([np.max(np.where(z[:,1]<=t,z[:,0],-np.inf)) for t in T])
    A={k:np.array([T-np.array(r) for r in v]) for k,v in ages.items() if v}
    if len(A)<3: continue
    ok=np.all([np.isfinite(v).all(0) for v in A.values()],0); kb=lambda f:sum(x["bytes"] for x in lo if f(x))/((b-a)/3600)/1e6
    step=np.median(np.diff([s for s,p in nb])); r=dict(site=c,step=float(step),fin=float(np.median(d1)),piece=float(np.median(d2)),first_mb=kb(lambda x:not x["vel"]),both_mb=kb(lambda x:True),n0b_mb=sum(x[3] for x in o["l3"] if x[0]=="N0B" and a<=x[1]<=b)/((b-a)/3600)/1e6,**{k:float(v[:,ok].mean()) for k,v in A.items()}); res.append(r)
    print(c,"a low scan every %.0f s | from beam to readable: finished %.0f s, piece %.0f s | average age s:"%(step,r["fin"],r["piece"]),", ".join(f"{k} {r[k]:.0f}" for k in W),"| MB an hour: finished %.1f, pieces %.1f, both %.1f"%(r["n0b_mb"],r["first_mb"],r["both_mb"]))
for n,s in(("storm mode (step under 160 s)",[r for r in res if r["step"]<160]),("others",[r for r in res if r["step"]>=160])):
    if s: print(n,len(s),{k:round(float(np.mean([r[k] for r in s])),1) for k in("step","fin","piece","finished scan","pieces, first pass","pieces, both passes","n0b_mb","first_mb","both_mb")})
json.dump(res,open("gain.json","w"))
