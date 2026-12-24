"""How the likelihood becomes a map: echo asked for on the tilt that sees past the mountain, the hole over the radar filled from around it. python3 m9.py B"""
from m7 import *
def fin2(P,p0=None,cap=10,hole=True,tilt=True,strongkeep=None):
    p0,D=topmap(P,p0); D=np.minimum(D,cap); vm=np.nan_to_num(L.g("vm1"),nan=-10); some=(vm>-9.99) if tilt else (L.g("e1")>0); base=val.copy()
    if hole:
        h=(km<2.2); ring=np.fmax(np.nan_to_num(L.g("m4"),nan=-10),np.nan_to_num(L.g("m4N1B"),nan=-10)); some=some|(h&(ring>-9.99)); base=np.where(h,np.maximum(base,ring),base)
    return p0,np.where((P>=p0)&some,np.maximum(base,D),-99)
if __name__=="__main__":
    N=[]
    for nm in sys.argv[2].split(","):
        P=np.load(H+f"/../data/V_{nm}.npy"); p0,v=final(P,None)
        for t,(h,k) in {"":(None,None)," tilt":(False,True)," tilt+hole":(True,True)}.items():
            x=v if h is None else fin2(P,None,hole=h,tilt=k)[1]; n=nm[:14]+t; N.append(n); S.add(n,L.sp(x))
    S.show(N,groups=False); S.show([n for n in N if n.endswith("hole")]+[N[0]],head=False)
    T=S.T; q=(L.g("km")[L.st]<2.2)
    print("hole:",int((q&T.wet).sum()),"wet",{n:"rain %.0f dry %.1f"%tuple(x[0] for x in K.at5(K.curve(T,S.C[n][0],q),5)) for n in["noaa:hsr","noaa:base"]+N})
    q=(L.g("tilt")[L.st]>0); print("higher tilt used:",int((q&T.wet).sum()),"wet",{n:"rain %.0f dry %.1f"%tuple(x[0] for x in K.at5(K.curve(T,S.C[n][0],q),5)) for n in["noaa:hsr","noaa:base"]+N})
