"""Loop pictures between two scans: the middle one of three scans is left out and made from the other two. python3 between.py tune|test"""
import sys,json; from fl import *
S=sys.argv[1]; rows=[]; m0=(RR>8)&(RR<190)
for e in events(S):
    for site in e.sites:
        q=e.of(site)
        for a,b,c in list(zip(q,q[1:],q[2:]))[::3]:
            if c["t"]-a["t"]>1300 or not a["motion"].get("old") or not c["motion"].get("old") or not c["motion"]["old"]["v5"]: continue
            T=field(b); m=m0&~np.isnan(T)
            if ((T>=20)&m).sum()<75: continue
            Fa,Fc=motion(a,"field"),motion(c,"field"); d1,d2=b["t"]-a["t"],c["t"]-b["t"]; u=field(a,Fa,d1); w=field(c,Fc,-d2); u2=field(a,Fc,d1); g=d2/(d1+d2)
            V={"last scan as it is":field(a),"last scan moved":u,"both, moved to each other":u2*g+w*(1-g),"both, just faded":field(a)*g+field(c)*(1-g)}; r=dict(ev=e.id,d1=d1,d2=d2)
            for k,A in V.items(): z=m&~np.isnan(A); x=(np.maximum(A,T)>=20)&z; r[k]=[*map(int,csi(A,T,20,z)),*map(int,csi(A,T,40,z)),float(np.abs(A-T)[x].sum()),int(x.sum()),float(np.corrcoef(A[z],T[z])[0,1])]
            rows.append(r)
json.dump(rows,open(H+f"/between_{S}.json","w")); print(len(rows),"left-out scans,",len({r["ev"] for r in rows}),"hours, last scan %.1f min before, next %.1f after"%(np.median([r["d1"] for r in rows])/60,np.median([r["d2"] for r in rows])/60))
for k in ("last scan as it is","last scan moved","both, just faded","both, moved to each other"): a=np.array([r[k] for r in rows]); print(f"{k:28s} both 20+ {100*a[:,0].sum()/a[:,1].sum():.1f}%  both 40+ {100*a[:,2].sum()/a[:,3].sum():.1f}%  dB off {a[:,4].sum()/a[:,5].sum():.2f}  likeness {a[:,6].mean():.3f}")
