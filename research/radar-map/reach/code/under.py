"""What belongs under our map where every beam is over 3 km up: nothing, NOAA, our estimate, or both? python3 under.py B"""
from final import *
Pf=np.load(H+"/../data/F_ours.npy"); Pn=np.load(H+"/../data/F_ours_without_forecast.npy"); a=fin2(Pf)[1]; b=fin2(Pn)[1]; val=np.nan_to_num(L.g("val"),nan=-99); far=np.nan_to_num(L.g("agl"),nan=99)>3
own=np.where((val>=15)&(a<5),np.maximum(a,b),a); est=np.where(far&(own<5)&(Pf>=.922),6.,own); T=S.T
nb=lambda n:np.concatenate([np.nan_to_num(np.asarray(v,float),nan=-99) for v in S.V[n]])
flat=lambda V:np.concatenate([np.asarray(v,float) for v in V]); own_,est_,far_=flat(L.sp(own)),flat(L.sp(est)),flat(L.sp(far.astype(float)))>0
def back(x): o=[];i=0; 
def back(x):
    o=[];i=0
    for v in L.sp(own): o.append(x[i:i+len(v)]); i+=len(v)
    return o
B_,H_=nb("noaa:base"),nb("noaa:hsr"); Z={"ours":own_,"ours+estimate":est_}
for nm,u in(("base",B_),("lowest",H_)): Z[f"ours, NOAA {nm} under it"]=np.where(far_&(own_<5),u,own_); Z[f"ours, est, NOAA {nm} under it"]=np.where(far_&(est_<5),u,est_); Z[f"ours inside, NOAA {nm} outside"]=np.where(far_,u,own_)
N=[]
for n,z in Z.items(): S.add(n,back(z)); N.append(n)
S.show(N,groups=False); q=far[L.st]; print("beam over 3 km up:",int((q&T.wet).sum()),"wet")
for n in["noaa:hsr","noaa:base"]+N:
    C=K.curve(T,S.C[n][0],q); x=K.at5(C,5); o="  %-34s RIGHT %.1f rain %.1f dry %.1f"%(n,(x[0][0]+x[1][0])/2,x[0][0],x[1][0])
    for z in("noaa:hsr","noaa:base"):
        if z!=n: e,r=K.even(C,K.curve(T,S.C[z][0],q),5); o+="  vs %s %+.1f (%+.1f %+.1f)%s"%(z,(e-r)[0],*K.ci(e-r),K.sure(e-r))
    print(o)
