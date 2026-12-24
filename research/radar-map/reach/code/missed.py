"""Storms the forecast didn't have: does our cleaner hide them? python3 missed.py B"""
from final import *
Pf=np.load(H+"/../data/F_ours.npy"); Pn=np.load(H+"/../data/F_ours_without_forecast.npy"); M=pickle.load(open(H+"/../data/final.pkl","rb")); print([k for k in M["ours"]["cols"] if k not in M["ours without forecast"]["cols"]]); 
import inspect; print(inspect.signature(fin2)); V={"ours":L.sp(fin2(Pf)[1]),"ours without forecast":L.sp(fin2(Pn)[1])}
for n in V: S.add(n,V[n])
T=S.T; fc=[k for k in M["ours"]["cols"] if k not in M["ours without forecast"]["cols"]]; X={k:np.nan_to_num(L.g(k)[L.st]) for k in fc}; print({k:np.percentile(v,[5,50,95,100]).round(2).tolist() for k,v in X.items()})
raw=np.nan_to_num(L.g("val"),nan=-99)[L.st]; ln=np.nan_to_num(L.g("g_n25")[L.st]) if "g_n25" in c else np.zeros(len(raw))
def row(nm,q):
    o=f"{nm}: wet {int((q&T.wet).sum())} dry {int((q&~T.wet).sum())}"
    for n in["noaa:base","noaa:hsr"]+list(V):
        x=K.at5(K.curve(T,S.C[n][0],q),5); o+=f" | {n} {x[0][0]:.1f}/{x[1][0]:.1f}"
        if n in V:
            for z in("noaa:hsr",): e,r=K.even(K.curve(T,S.C[n][0],q),K.curve(T,S.C[z][0],q),5); o+=" vs hsr %+.1f (%+.1f %+.1f)%s"%((e-r)[0],*K.ci(e-r),K.sure(e-r))
    print(o,flush=True)
wide=[k for k in fc]; none=np.ones(len(raw),bool)
for k in fc: none&=X[k]<=(.05 if "p" in k.lower() else 5)
row("everything",np.ones(len(raw),bool)); row("the forecast has no rain here (all three fields empty)",none); row("  and no rain in the forecast, raw echo 20+",none&(raw>=20)); row("  raw echo 30+",none&(raw>=30)); row("  raw echo 40+",none&(raw>=40)); row("forecast has rain",~none)
row("thunder in the last 15 min within 25 km",ln>0); row("  and no rain in the forecast",(ln>0)&none)
