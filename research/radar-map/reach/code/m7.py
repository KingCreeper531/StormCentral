"""Groups on top of the small cleaner: way past mountains, habit table, classes of the next tilts, neighbour."""
from m6 import *
mt=["blk0","agl","tilt","val","vm1"]; cls2=[k for k in c if k.endswith("NAH") or k.endswith("N1H")]; nb2=["val2","agl2"]+[k for k in c if k.endswith("~2")]; s2=[k for k in small if k!="km"]+["km"]
S7={"s22+mountain":small+mt,"s22+mountain+habit":small+mt+hab,"..+1.3 deg+classes":small+mt+hab+T_("N1B")+[k for k in cls2 if k.endswith("N1H")],"..+neighbour 2":small+mt+hab+T_("N1B")+[k for k in cls2 if k.endswith("N1H")]+nb2,"s22+mount+habit+neigh":small+mt+hab+nb2,"..+satellite":small+mt+hab+T_("N1B")+[k for k in cls2 if k.endswith("N1H")]+nb2+sat}
if __name__=="__main__":
    N=[]
    for nm,cc in S7.items():
        P=L.cv(cc); np.save(H+f"/../data/U{len(N)}.npy",P); p0,v=final(P,None); N.append(nm); S.add(nm,L.sp(v)); print(f"{nm}: {len(cc)} cols, logloss {L.ll(P):.4f}, p0 {p0:.3f}, {time.time()-t0:.0f} s",flush=True)
    S.show(N,groups=False); S.show([N[1],N[3],N[5]],head=False)
