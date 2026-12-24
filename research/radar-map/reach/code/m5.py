"""Which files does the cleaner really need, and how small may it be? All on storms the model never saw."""
import os; os.environ["OMP_NUM_THREADS"]="1"
from m3 import *
def final(P,p0,cap=10,e=None):
    """what goes on the map: the measured value where rain is likely; weak echo there is lifted to the lightest colours, never above cap; nothing where the radar has no echo within 1.2 km"""
    p0,D=topmap(P,p0); e1=L.g("e1"); return p0,np.where((P>=p0)&(e1>0),np.maximum(val,np.minimum(D,cap)),-99)
E1=[k for k in c if k in("km","el","age","v","med1","max1","tg","tr","val","vm1","agl","tilt")]
Z=lambda r:[f"{a}{r}" for a in("e","m")]+[f"f{a}_{r}" for a in(0,5,15,25)]
cl=lambda r:[f"{a}{r}" for a in("bio","clu","ice","rain","big","hail")]
n0b=["km","v","max1","tg","tr"]+Z(1)+Z(4)+Z(12)+Z(30); n0h=cl(1)+cl(4)+cl(12)+["unk1","unk4"]; n0c=[k for k in c if k in("cc1","cch1","ccl1","cc4","cch4","ccl4")]; top=["topx4","topm4","topx12","topm12"]; n1b=[k for k in c if k.endswith("N1B") and "~" not in k]
hab=["habit","habitm","usual"]; blk=["blk0","agl","tilt","val"]
small=["m30","f5_30","f15_30","m12","f5_12","f15_12","ice12","rain12","bio12","clu12","big12","cch4","ccl4","cc4","topx12","topx4","topm12","m4","f5_4","m1","v","km"]
sets={"own (all tilts)":[k for k in c if k[:2] not in("s_","h_") and "~" not in k and k[:3]!="all" and k not in("val2","val3","agl2","agl3")],"lowest+classes+corr+tops":n0b+n0h+n0c+top,"  +habit":n0b+n0h+n0c+top+hab,"  +0.9..3.1 tilt value":n0b+n0h+n0c+top+blk+["vm1"],"lowest+classes+tops":n0b+n0h+top,"lowest+classes":n0b+n0h,"lowest only":n0b,"small 22":small}
if __name__=="__main__":
    N=[]
    for nm,cc in sets.items():
        P=L.cv(cc); np.save(H+f"/../data/R_{nm.strip().replace(' ','_')}.npy",P); p0,v=final(P,None); N.append(nm); S.add(nm,L.sp(v)); print(f"{nm}: {len(cc)} cols, logloss {L.ll(P):.4f}, p0 {p0:.3f}, {time.time()-t0:.0f} s",flush=True)
        if nm=="small 22":
            for est,lv in((60,8),(40,8),(40,16)): P=L.cv(cc,est=est,leaves=lv,lr=.15); p0,v=final(P,None); n=f"small {est}x{lv}"; N.append(n); S.add(n,L.sp(v)); print(n,"logloss %.4f p0 %.3f"%(L.ll(P),p0),flush=True)
    S.show(N,groups=False); S.show(N[:2]+["small 22"],head=False)
