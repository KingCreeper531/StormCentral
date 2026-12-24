"""Ours with the estimate where every beam is over 3 km up (or none sees the place). python3 m10.py B"""
from final import *
def combine(P,Pe,up=3.,pe=None,target=None):
    """measured map, plus 'estimate' (6 dBZ, drawn hatched) where the beam is over `up` km above the ground and rain is likely"""
    v=fin2(P,PZ)[1] if PZ else fin2(P)[1]; a=np.nan_to_num(L.g("agl"),nan=99)>up; return np.where(a&(v<5)&(Pe>=pe),6.,v),a
PZ=None
if __name__=="__main__":
    P=np.load(H+"/../data/F_ours.npy"); Pe=np.load(H+"/../data/E_radar_too.npy"); Pf=np.load(H+"/../data/E_sat+light+forecast.npy"); S.add("ours",L.sp(fin2(P)[1])); N=["ours"]; T=S.T
    a=np.nan_to_num(L.g("agl"),nan=99)>3; q=a[L.st]; want=K.at5(K.curve(T,S.C["noaa:hsr"][0],q),5)[1][0]; print("NOAA hsr dry right where beam >3 km: %.2f"%want)
    for nm,E_ in(("radar too",Pe),("no radar",Pf)):
        lo,hi=0,1
        for _ in range(14):
            pe=(lo+hi)/2; x,_a=combine(P,E_,3.,pe); d=K.at5(K.curve(T,x[L.st],q),5)[1][0]; lo,hi=(pe,hi) if d<want else (lo,pe)
        n="ours+estimate "+nm; N.append(n); S.add(n,L.sp(combine(P,E_,3.,pe)[0])); print(n,"from likelihood %.3f"%pe,flush=True)
    S.show(N)
