from quick import *; t0=time.time(); L=Q(sys.argv[1]); S=L.S; c=L.cols; print(len(L.FR),"moments %.0f s"%(time.time()-t0),flush=True)
val=np.nan_to_num(L.g("val"),nan=-99); km=L.g("km")
def topmap(P,p0=None,dry=97.2,strong=30):
    """probability -> dBZ a radar close by would show at the same probability; strong echo keeps its measured value. p0: from there on it's shown"""
    if p0 is None:   # as much false echo as NOAA's lowest-beam map
        T=S.T; d=L.st&~L.y; 
        lo,hi=0.,1.
        for _ in range(18):
            p0=(lo+hi)/2; v=[np.where(p[:x.ns]>=p0,10,-99.) for p,x in zip(L.sp(P),L.FR)]; q=dryright(np.concatenate(v)); lo,hi=(p0,hi) if q<dry else (lo,p0)
    near=(km>20)&(km<90)&L.st; a=np.sort(val[near&(val>=5)&(P>=p0)]); b=np.sort(P[near&(P>=p0)]); D=np.interp(np.interp(P,b,np.linspace(0,1,len(b))),np.linspace(0,1,len(a)),a); D=np.maximum(D,5)
    return p0,np.where(P>=p0,np.where(val>=strong,np.maximum(val,D),np.minimum(D,np.maximum(strong,val))),-99)
def dryright(v):
    T=S.T; W=np.ones(len(T.bcase)); wet=T.wet; n=np.bincount(T.frame[wet],minlength=len(L.FR)); d=np.bincount(T.frame[~wet],weights=(v[~wet]<5).astype(float),minlength=len(L.FR))/np.bincount(T.frame[~wet],minlength=len(L.FR)); return 100*(n*d).sum()/n.sum()
if __name__=="__main__":
    own=[k for k in c if k[:2] not in("s_","h_") and "~" not in k and k[:3]!="all" and k not in("val2","val3","agl2","agl3")]; rad=[k for k in c if k[:2] not in("s_","h_")]; sat=[k for k in c if k[:2]=="s_"]; mod=[k for k in c if k[:2]=="h_"]
    names=[]
    for nm,cc in(("own",own),("own+sat",own+sat),("rad+sat+model",c)):
        P=L.cv(cc); np.save(H+f"/../data/Q_{nm}.npy",P); p0,v=topmap(P); names.append(f"{nm} map"); S.add(names[-1],L.sp(v)); print(nm,"logloss %.4f p0 %.2f, %.0f s"%(L.ll(P),p0,time.time()-t0),flush=True)
        if nm in("own","rad+sat+model"):
            G={"value at the gate":["v","val","vm1","med1","max1"],"mean 1 km":["m1","e1"]+[f"f{a}_1" for a in(0,5,15,25)],"mean 4 km":["m4","e4"]+[f"f{a}_4" for a in(0,5,15,25)],"mean 12 km":["m12","e12"]+[f"f{a}_12" for a in(0,5,15,25)],"mean 30 km":["m30","e30"]+[f"f{a}_30" for a in(0,5,15,25)],"texture":["tg","tr"],"classes 1":["bio1","clu1","ice1","rain1","big1","hail1","unk1"],"classes 4":["bio4","clu4","ice4","rain4","big4","hail4","unk4"],"classes 12":["bio12","clu12","ice12","rain12","big12","hail12"],"correlation":[k for k in c if k[:2]=="cc"],"tops":["topx4","topm4","topx12","topm12"],"0.9 deg":[k for k in own if k.endswith("NAB")],"1.3":[k for k in own if k.endswith("N1B")],"1.8":[k for k in own if k.endswith("NBB")],"2.4":[k for k in own if k.endswith("N2B")],"3.1":[k for k in own if k.endswith("N3B")],"classes 0.9":[k for k in own if k.endswith("NAH")],"classes 1.3":[k for k in own if k.endswith("N1H")],"distance, height":["km","agl","el","tilt"],"direction":["az"],"age":["age"],"blocked":["blk0","blk1","blk2"],"habit":["habit","habitm","usual"],"second radar":[k for k in c if k.endswith("~2") or k in("val2","agl2")],"third radar":[k for k in c if k.endswith("~3") or k in("val3","agl3")],"all radars":[k for k in c if k[:3]=="all"],"satellite":sat,"forecast":mod}
            b,o=perm(L,cc,P,G); print("  worse without (x1000):",", ".join(f"{n} {1000*d:.1f}" for d,n in o),flush=True)
    S.show(names)
