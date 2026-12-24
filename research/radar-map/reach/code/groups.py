"""The final rule on the tuning cases, by place. python3 groups.py B"""
from final import *
Pf=np.load(H+"/../data/F_ours.npy"); Pn=np.load(H+"/../data/F_ours_without_forecast.npy"); a=fin2(Pf)[1]; b=fin2(Pn)[1]; val=np.nan_to_num(L.g("val"),nan=-99); far=np.nan_to_num(L.g("agl"),nan=99)>3
own=np.where((val>=15)&(a<5),np.maximum(a,b),a); est=np.where(far&(own<5)&(Pf>=.922),6.,own); S.add("ours",L.sp(own)); S.add("ours+estimate",L.sp(est)); S.show(["ours","ours+estimate"])
