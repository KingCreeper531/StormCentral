"""The forecast may add echo, never take it away alone. python3 safe.py B"""
from final import *
Pf=np.load(H+"/../data/F_ours.npy"); Pn=np.load(H+"/../data/F_ours_without_forecast.npy"); M=pickle.load(open(H+"/../data/final.pkl","rb")); fc=[k for k in M["ours"]["cols"] if k not in M["ours without forecast"]["cols"]]; T=S.T
a=fin2(Pf)[1]; b=fin2(Pn)[1]; val=np.nan_to_num(L.g("val"),nan=-99); none=np.ones(len(val),bool)
for k in fc: none&=np.nan_to_num(L.g(k))<=(.05 if "p" in k.lower() else 5)
Z={"ours":a,"without forecast":b,"either":np.maximum(a,b)}
for k in(10,15,20): Z[f"either, {k}+ raw"]=np.where((val>=k)&(a<5),np.maximum(a,b),a)
for p in(.955,.965,.975): Z[f"either, without from {p}"]=np.where(Pn>=p,np.maximum(a,b),a)
N=[]
for n,z in Z.items(): S.add(n,L.sp(z)); N.append(n)
S.show(N,groups=False); q=none[L.st]; ln=np.nan_to_num(L.g("g_n25")[L.st]); r=val[L.st]
for nm,m in(("no rain in the forecast",q),("same, raw 15+",q&(r>=15)),("same, thunder near",q&(ln>0))):
    print(nm,int((m&T.wet).sum()),"wet",int((m&~T.wet).sum()),"dry: "+" | ".join(n+" %.1f/%.1f"%tuple(K.at5(K.curve(T,S.C[n][0],m),5)[j][0] for j in(0,1)) for n in["noaa:base","noaa:hsr"]+N))
