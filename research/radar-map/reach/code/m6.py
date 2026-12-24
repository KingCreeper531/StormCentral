"""Which extra tilts are worth their traffic? And the neighbour radar, satellite, forecast on top."""
from m5 import *
T_=lambda t:[a+t for a in("v","m1","m4","f5","e4","f5w")]; nb=[k for k in c if k.endswith("~2") or k.endswith("~3") or k[:3]=="all" or k in("val2","val3","agl2","agl3")]; sat=[k for k in c if k[:2]=="s_"]; mod=[k for k in c if k[:2]=="h_"]
A=sets["own (all tilts)"]
S6={"s22 +0.9":small+T_("NAB"),"s22 +1.3":small+T_("N1B"),"s22 +1.8,2.4,3.1":small+T_("NBB")+T_("N2B")+T_("N3B"),"s22 +all tilts":small+sum([T_(t) for t in TI[1:]],[]),"s22 +neighbours":small+nb,"s22 +tilts+neighbours":small+sum([T_(t) for t in TI[1:]],[])+nb,"s22+tilts+neigh+sat":small+sum([T_(t) for t in TI[1:]],[])+nb+sat,"  ...+forecast":small+sum([T_(t) for t in TI[1:]],[])+nb+sat+mod}
if __name__=="__main__":
    N=[]
    for nm,cc in S6.items():
        P=L.cv(cc); np.save(H+f"/../data/T_{nm.strip().replace(' ','_').replace('/','')}.npy",P); p0,v=final(P,None); N.append(nm); S.add(nm,L.sp(v)); print(f"{nm}: {len(cc)} cols, logloss {L.ll(P):.4f}, p0 {p0:.3f}, {time.time()-t0:.0f} s",flush=True)
    S.show(N,groups=False); S.show([N[3],N[5],N[7]],head=False)
