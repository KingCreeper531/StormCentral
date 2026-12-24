import sys; sys.path.insert(0,"."); from s3 import *
S="PABC PACG PAEC PAHG PAIH PAKC PAPD PHKI PHKM PHMO PHWA TJUA PGUA RKSG RKJK RODN".split()
for day in ("2025/09/27","2026/02/13","2025/05/17"):
    t=0; r=[]
    for s in S:
        k=[x for x in ls(L2,f"{day}/{s}/") if not x[0].endswith("_MDM")]; b=sum(x[2] for x in k); t+=b; r.append(f"{s} {len(k)} {b/1e9:.2f}")
    print(day,"GB",round(t/1e9,1)," | ".join(r))
