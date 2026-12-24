"""The sealed check: moments and storms nobody tuned for, with everything frozen (final.pkl, final_e.pkl). python3 check.py C "why" """
import os; os.environ["OMP_NUM_THREADS"]="1"
from quick import *; import datetime,pickle; L=Q(sys.argv[1]); S=L.S; c=L.cols; g=L.g; open(H+"/../check_uses.log","a").write(f"{datetime.datetime.now(datetime.timezone.utc):%Y-%m-%d %H:%M} UTC | {sys.argv[1]} | {sys.argv[2]}\n")
val=np.nan_to_num(g("val"),nan=-99); km=g("km"); M=pickle.load(open(H+"/../data/final.pkl","rb")); E=pickle.load(open(H+"/../data/final_e.pkl","rb")); pr=lambda m:m["model"].predict_proba(L.M[:,[c.index(k) for k in m["cols"]]])[:,1]
def show(P,m):
    vm=np.nan_to_num(g("vm1"),nan=-10); h=km<2.2; ring=np.fmax(np.nan_to_num(g("m4"),nan=-10),np.nan_to_num(g("m4N1B"),nan=-10)); some=(vm>-9.99)|(h&(ring>-9.99)); base=np.where(h,np.maximum(val,ring),val); return np.where((P>=m["p0"])&some,np.maximum(base,m["D"][(P*2000).astype(int)]),-99)
N=[]; V={}
for nm,m in M.items(): V[nm]=show(pr(m),m); N.append(nm); S.add(nm,L.sp(V[nm]))
far=np.nan_to_num(g("agl"),nan=99)>3
for nm,m in E.items(): P=pr(m); n="ours+estimate"+(" no radar" if nm[0]=="s" else ""); N.append(n); S.add(n,L.sp(np.where(far&(V["ours"]<5)&(P>=m["pe"]),6.,V["ours"])))
S.show(N); T=S.T; q=far[L.st]; near=np.isfinite(g("t_km")[L.st])
for nm,m in(("beam over 3 km up",q),("near an airport radar",near),("near an airport radar, it's 0.3 km lower",near&(g("t_lower")[L.st]>.3)),("hole, under 2.2 km",km[L.st]<2.2),("higher tilt used",g("tilt")[L.st]>0)):
    C={k:K.curve(T,S.C[k][0],m) for k in["noaa:hsr","noaa:base"]+N}; print(f"\n{nm}: {int((m&T.wet).sum())} wet")
    for n in C:
        a=K.at5(C[n],5); o=f"  {n:24s} RIGHT {(a[0][0]+a[1][0])/2:5.1f} rain {a[0][0]:5.1f} dry {a[1][0]:5.1f}"
        for z in("noaa:hsr","noaa:base","ours"):
            if z!=n: e,r=K.even(C[n],C[z],5); o+="  vs %s %+5.1f (%+.1f %+.1f)%s"%(z,(e-r)[0],*K.ci(e-r),K.sure(e-r))
        print(o)
print("\nclear places by moment, % with 5+ / 20+ dBZ: base, hsr, ours, ours without forecast")
for i,x in enumerate(L.FR):
    if x.n-x.ns<300: continue
    print(f"  {x.id:26s}{x.n-x.ns:5d} "+"  ".join("%.2f/%.2f"%tuple(100*np.mean(np.nan_to_num(S.V[n][i][x.ns:],nan=-99)>=k) for k in(5,20)) for n in("noaa:base","noaa:hsr","ours","ours without forecast")))
