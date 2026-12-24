"""Airport radars, satellite and the short forecast on top of the chosen cleaner. All on storms the model never saw. python3 m8.py B"""
from m7 import *
base41=S7["..+1.3 deg+classes"]; td_=[k for k in c if k[:2]=="t_"]; sat_=[k for k in c if k[:2]=="s_"]; mod_=[k for k in c if k[:2]=="h_"]; md3=[k for k in mod_ if k.split("_")[1][:2] in("pr","rc","rd")]
S8={"base41":base41,"+airport":base41+td_,"+forecast":base41+mod_,"+forecast rain only":base41+md3,"+airport+forecast":base41+td_+mod_,"+sat":base41+sat_,"+sat+forecast":base41+sat_+mod_}
if __name__=="__main__":
    print("airport cols",td_,"forecast cols",mod_,flush=True); N=[]
    for nm,cc in S8.items():
        P=L.cv(cc); np.save(H+f"/../data/V_{nm.replace(' ','_')}.npy",P); p0,v=final(P,None); N.append(nm); S.add(nm,L.sp(v)); print(f"{nm}: {len(cc)} cols, logloss {L.ll(P):.4f}, p0 {p0:.3f}, {time.time()-t0:.0f} s",flush=True)
    S.show(N,groups=False); S.show(["base41","+forecast","+airport+forecast"],head=False)
    near=np.isfinite(L.g("t_km")[L.st]); T=S.T; print("\nnear an airport radar (90 km):",int((near&T.wet).sum()),"wet")
    for m,q in(("all near one",near),("airport radar 0.3 km lower",near&(L.g("t_lower")[L.st]>.3)),("within 50 km",near&(L.g("t_km")[L.st]<50))):
        C={k:K.curve(T,S.C[k][0],q) for k in["noaa:hsr","noaa:base","base41","+airport","+forecast","+airport+forecast"]}
        for k in("base41","+airport","+forecast","+airport+forecast"):
            a=K.at5(C[k],5); o=f"  {m:28s}{k:20s} RIGHT {(a[0][0]+a[1][0])/2:5.1f}"
            for r in("noaa:hsr","noaa:base","base41"):
                if r!=k: e,z=K.even(C[k],C[r],5); o+=f"  vs {r} %+5.1f (%+.1f %+.1f)%s"%((e-z)[0],*K.ci(e-z),K.sure(e-z))
            print(o)
