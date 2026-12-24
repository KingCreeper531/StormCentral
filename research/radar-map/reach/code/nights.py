"""False echo at clear places, moment by moment and winter against the rest. python3 nights.py B"""
from final import *
P=np.load(H+"/../data/F_ours.npy"); V={"ours":L.sp(fin2(P)[1])}; W={}
for i,x in enumerate(L.FR):
    m=x.n-x.ns
    if m<300: continue
    r={}
    for n in("noaa:base","noaa:hsr","ours"):
        z=np.nan_to_num((V[n] if n in V else S.V[n])[i][x.ns:],nan=-99); r[n]=[int((z>=k).sum()) for k in(5,20)]
    mo=x.id.split("-")[-2][2:4]; k="winter" if mo in("12","01","02") else "summer half" if mo in("05","06","07","08","09") else "spring and autumn"; W.setdefault(k,[]).append((m,r)); 
    if "clear" in x.id or "birds" in x.id or "quiet" in x.id: W.setdefault("clear nights, all",[]).append((m,r)); print(f"  {x.id:26s}{m:5d} "+"  ".join("%.2f/%.2f"%tuple(100*v/m for v in r[n]) for n in r))
for k,q in W.items(): M=sum(a for a,_ in q); print(f"{k:20s}{len(q):3d} moments {M:6d} places: "+"  ".join(n+" %.3f/%.3f"%tuple(100*sum(b[n][j] for _,b in q)/M for j in(0,1)) for n in("noaa:base","noaa:hsr","ours")))
