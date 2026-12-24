"""Does the table of always-echoing places cost real rain there? python3 habitwet.py B"""
from final import *
P=np.load(H+"/../data/F_ours.npy"); S.add("ours",L.sp(fin2(P)[1])); T=S.T; print([k for k in c if "hab" in k or "usual" in k or "share" in k]); hb=np.nan_to_num(L.g([k for k in c if "hab" in k or "share" in k][0])[L.st]); print(np.percentile(hb,[50,90,99,100]))
top=np.nanmax(hb); u=100 if top>2 else 1
for a,b in((0,.1),(.1,.3),(.3,.5),(.5,1.01)):
    q=(hb>=a*u)&(hb<b*u); o=f"echo in {a*100:.0f} to {min(b,1)*100:.0f}% of random scans: wet {int((q&T.wet).sum())} dry {int((q&~T.wet).sum())}"
    for n in("noaa:base","noaa:hsr","ours"):
        x=K.at5(K.curve(T,S.C[n][0],q),5); o+=f" | {n} RIGHT {(x[0][0]+x[1][0])/2:.1f} rain {x[0][0]:.1f} dry {x[1][0]:.1f}"
    print(o)
