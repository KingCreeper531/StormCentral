"""The estimate without any further data: the cleaner's own likelihood (small files + forecast's rain fields) where every beam is over 3 km up, without asking for echo. python3 m11.py B"""
from m10 import *
P=np.load(H+"/../data/F_ours.npy"); Pe=np.load(H+"/../data/E_radar_too.npy"); S.add("ours",L.sp(fin2(P)[1])); T=S.T; N=["ours"]; q=(np.nan_to_num(L.g("agl"),nan=99)>3)[L.st]; want=K.at5(K.curve(T,S.C["noaa:hsr"][0],q),5)[1][0]
for nm,E_ in(("same likelihood",P),("with satellite",Pe)):
    lo,hi=0,1
    for _ in range(14): pe=(lo+hi)/2; x,_a=combine(P,E_,3.,pe); d=K.at5(K.curve(T,x[L.st],q),5)[1][0]; lo,hi=(pe,hi) if d<want else (lo,pe)
    S.add("est "+nm,L.sp(combine(P,E_,3.,pe)[0])); N.append("est "+nm); print(nm,"from %.3f"%pe)
S.show(N,groups=False); C={n:K.curve(T,S.C[n][0],q) for n in["noaa:hsr","noaa:base"]+N}
for n in C: a=K.at5(C[n],5); print("beam over 3 km up",n,"RIGHT %.1f rain %.1f dry %.1f"%((a[0][0]+a[1][0])/2,a[0][0],a[1][0]),*["vs %s %+.1f (%+.1f %+.1f)"%(z,(e-r)[0],*K.ci(e-r)) for z in("noaa:hsr","noaa:base") if z!=n for e,r in [K.even(C[n],C[z],5)]])
