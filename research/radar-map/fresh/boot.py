import json,numpy as np
r=json.load(open("lead_test.json")); print({k:r[0][k] for k in r[0] if not isinstance(r[0][k],list)}); L=[k for k in r[0] if "lead" in k or k in("dt","L")]; 
g=np.random.default_rng(1); lead=np.array([x[L[0]] for x in r]); m=lead/60 if lead.max()>100 else lead
for lo,hi in((2,4.5),(4.5,7.5),(7.5,11.5),(11.5,16.5),(16.5,22),(22,40)):
    u=[x for x,z in zip(r,m) if lo<=z<hi]; ev=sorted({x["ev"] for x in u}); by={e:[x for x in u if x["ev"]==e] for e in ev}
    def s(rows,w,i): a=np.array([x[w] for x in rows]); return 100*a[:,i].sum()/max(1,a[:,i+1].sum())
    for a,b in(("field","stay"),("field","build"),("trend","field")):
        o=[]
        for i in(0,2):
            q=[s(sum([by[ev[j]] for j in g.integers(0,len(ev),len(ev))],[]),a,i) for _ in range(1)]
            d=[]
            for _ in range(400): p=sum([by[ev[j]] for j in g.integers(0,len(ev),len(ev))],[]); d.append(s(p,a,i)-s(p,b,i))
            o.append("%+.1f (%+.1f to %+.1f)"%(s(u,a,i)-s(u,b,i),*np.percentile(d,[2.5,97.5])))
        print(lo,hi,a,"-",b,"20+:",o[0],"35+:",o[1])
