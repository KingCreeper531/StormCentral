from lab2 import *
t0=time.time(); L=Lab(); S=L.S; c=L.cols; print(len(L.FR),"moments",time.time()-t0,flush=True)
if all(v is not None for v in L.v1): S.add("v1",L.v1)
raw=[x.X["val"] for x in L.FR]; S.add("raw, best beam",raw)
v1r=lambda x:(x.X["ice1"]+x.X["rain1"]+x.X["hail1"]-x.X["bio1"]-x.X["clu1"]-x.X["big1"]>0)|((x.X["ice1"]+x.X["rain1"]+x.X["hail1"]+x.X["big1"]-x.X["bio1"]-x.X["clu1"]>0)&(x.X["topx4"]>=10))|(x.X["topx4"]>=18)
S.add("v1 rule, tilt past mountains",[np.where(v1r(x),x.X["val"],-99) for x in L.FR])
own=[k for k in c if k[:2] not in("s_","h_") and "~" not in k and k[:3]!="all" and k not in("val2","val3","agl2","agl3")]; rad=[k for k in c if k[:2] not in("s_","h_")]; sat=[k for k in c if k[:2]=="s_"]; mod=[k for k in c if k[:2]=="h_"]
for nm,cc in(("own radar",own),("all radars",rad),("own+sat",own+sat),("all+sat",rad+sat),("all+sat+model",c)):
    P=L.cv(cc); np.save(H+f"/../data/P_{nm}.npy",P); print(nm,"%.0f s"%(time.time()-t0),flush=True); S.add("P "+nm,[60*p for p in L.sp(P)])
    for p0 in(.2,.35,.5): S.add(f"{nm} P>{p0}",[np.where(p>=p0,r,-99) for p,r in zip(L.sp(P),raw)])
S.show(groups=False)
S.show([n for n in S.C if n.endswith(">0.35")][:5],head=False)
