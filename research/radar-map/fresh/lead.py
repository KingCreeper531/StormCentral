"""How far off is a moved scan? Each radar's scan moved ahead 2 to 30 minutes against what the same radar then really saw. python3 lead.py tune|test"""
import sys,json; from fl import *; from fl import _a
S=sys.argv[1]; WAY=[("stay",{}),("build",{}),("field",{}),("trend",{})]; name=lambda w:w[0]+(f" {w[1]['km']}" if w[1] else "")
BIN=[2,4.5,7.5,12.5,17.5,25,35]; rows=[]; m0=(RR>8)&(RR<190)
for e in events(S):
    for site in e.sites:
        q=e.of(site)
        for i,s in enumerate(q):
            if i%2 or "old" not in s["motion"] or not (s["motion"]["old"]["v5"]) : continue
            seen=set()
            for t in q[i+1:]:
                L=(t["t"]-s["t"])/60; b=np.searchsorted(BIN,L)-1
                if b<0 or b>=len(BIN)-1 or b in seen: continue
                seen.add(b); T=field(t); m=m0&~np.isnan(T)
                if ((T>=20)&m).sum()<75: continue
                r=dict(ev=e.id,site=site,b=int(b),L=L)
                for w in WAY:
                    dt=t["t"]-s["t"]
                    if w[0]=="trend":      # growing goes on growing: what changed since the scan before (moved along) is added again, evened out over 14 km
                        p=[x for x in q if 240<=s["t"]-x["t"]<=720]
                        if not p: A=np.full(T.shape,np.nan)
                        else:
                            p=p[-1]; F=motion(s,"field"); d0=s["t"]-p["t"]; D=np.nan_to_num(field(s))-np.nan_to_num(field(p,F,d0)); c=np.cumsum(np.cumsum(np.pad(D,((4,3),(4,3))),0),1); D=(c[7:,7:]-c[:-7,7:]-c[7:,:-7]+c[:-7,:-7])/49; ix=np.clip(((back(F,GX,GY,dt)[0]+189)/2).round().astype(int),0,len(_a)-1); iy=np.clip(((back(F,GX,GY,dt)[1]+189)/2).round().astype(int),0,len(_a)-1); A0=field(s,F,dt); A=np.where(A0>0,np.maximum(0,A0+D[iy,ix]*min(1,dt/d0)),A0)
                    else: A=field(s,motion(s,w[0],**w[1]),dt)
                    k=m&~np.isnan(A); u=(np.maximum(A,T)>=20)&k; r[name(w)]=[*csi(A,T,20,k),*csi(A,T,35,k),*csi(A,T,45,k),float(np.abs(A-T)[u].sum()),int(u.sum()),float(np.corrcoef(A[k],T[k])[0,1])]
                rows.append({k:([float(x) for x in v] if isinstance(v,list) else v) for k,v in r.items()})
    print(e.id,len(rows),flush=True)
json.dump(rows,open(H+f"/lead_{S}.json","w"))
def show(rows):
    print(f"{'lead min':>9s} {'pairs':>6s} {'hours':>5s} | "+" | ".join(f"{name(w):>9s}" for w in WAY))
    for k,(lab,f) in enumerate([("both have 20+ dBZ %",lambda a:100*a[:,0].sum()/a[:,1].sum()),("both have 35+ %",lambda a:100*a[:,2].sum()/a[:,3].sum()),("both have 45+ %",lambda a:100*a[:,4].sum()/max(1,a[:,5].sum())),("dB off where rain",lambda a:a[:,6].sum()/a[:,7].sum()),("likeness",lambda a:a[:,8].mean())]):
        print(lab)
        for b in range(len(BIN)-1):
            R=[r for r in rows if r["b"]==b]
            if len(R)<5: continue
            print(f"{np.mean([r['L'] for r in R]):9.1f} {len(R):6d} {len({r['ev'] for r in R}):5d} | "+" | ".join(f"{f(np.array([r[name(w)] for r in R])):9.2f}" for w in WAY))
show(rows)
