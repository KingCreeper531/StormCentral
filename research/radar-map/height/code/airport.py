"""Does NOAA's strongest-echo map lean on the airport radars? If it did, it would fit them better the closer they are, more than ours (which surely doesn't use them)."""
import sys,json,numpy as np; sys.path.insert(0,"."); import comp_score as t
Z,T=t.Z,t.T; I=[c["s"]+c["h"] for c in T if c["s"]+c["h"]+"|ncr" in Z]; I=[i for i in I if all(t.get(i,n) is not None for n in("noaa2","noaa6","m100_360"))]; print(len(I),"moments"); rng=np.random.default_rng(1)
R=json.load(open("../../stick/radars.json"))
def dist(i): la,lo=t.AT[i][:2]; return min(np.hypot((r[2]-la)*111.2,(r[3]-lo)*111.2*np.cos(np.radians(la))) for r in R)
for lo,hi in((2,8),(8,15),(15,30),(30,50),(50,75)):
    ring=(t.D>=lo)&(t.D<hi); out=[]
    for i in I:
        tr=Z[i+"|ncr"][:464,:464].astype(int)*5; M=[t.get(i,n) for n in("noaa6","m100_360")]; k=ring&(tr>=15)&(M[0]>=5)&(M[1]>=5); e=[(m-tr-2.5)[k] for m in M]; out.append([k.sum()]+[x for v in e for x in(v.sum(),(v**2).sum())])
    q=np.array(out,float); f=lambda s:[np.sqrt(s[2+2*j]/s[0]-(s[1+2*j]/s[0])**2) for j in(0,1)]; b=np.array([np.subtract(*f(q[rng.integers(0,len(q),len(q))].sum(0))) for _ in range(500)]); a=f(q.sum(0)); print(f"{lo}-{hi} km from the airport radar: {int(q[:,0].sum())} squares, scatter NOAA {a[0]:.2f}, ours {a[1]:.2f}, NOAA minus ours {a[0]-a[1]:+.2f} ({np.percentile(b,2.5):+.2f} to {np.percentile(b,97.5):+.2f})")
print("km from the airport radar to the next normal one:",sorted(round(dist(i)) for i in I))
