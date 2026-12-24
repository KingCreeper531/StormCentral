"""Airport radars: at stations near one, is its picture closer to the ground than the normal radar's and NOAA's?"""
from feat import *
def tdbest(x):
    """best airport radar per point: nearest one on the air within 90 km -> row or -1"""
    k=x.tc("km"); ok=np.isfinite(x.tc("vTZ0")) if "vTZ0" in x.tn else np.zeros(len(k),bool); o=np.lexsort((np.where(ok,k,1e9),x.tpt)); p=x.tpt[o]; f=np.r_[True,p[1:]!=p[:-1]] if len(p) else np.zeros(0,bool); r=np.full(x.n,-1); q=o[f]; q=q[ok[q]&(k[q]<=90)]; r[x.tpt[q]]=q; return r
if __name__=="__main__":
    FR=load(("practice","reach")); T=K.Table([x.f for x in FR]); col={}
    for x in FR:
        j,v,m,h,ag=tilts(x); r=ranks(x,h)[0]; t=tdbest(x); g=lambda a,q:np.where(q>=0,a[np.maximum(q,0)],np.nan)[:x.ns]
        for n,a in(("nex",g(v,r)),("nexkm",g(x.c("km"),r)),("nexagl",g(ag,r)),("nexm1",g(m,r)),("wx",g(x.c("ice4")+x.c("rain4"),r)),("wx12",g(x.c("ice12")+x.c("rain12"),r)),("top",g(x.c("topx4"),r)),("td",g(x.tc("vTZ0"),t)),("tdm1",g(x.tc("m1TZ0"),t)),("tdf5",g(x.tc("f5_4TZ0"),t)),("tdkm",g(x.tc("km"),t)),("tdl",g(x.tc("vTZL"),t)),("tdh",g(x.tc("hTZ0"),t)),("base",x.noaa["base"][:x.ns]),("hsr",x.noaa["hsr"][:x.ns])): col.setdefault(n,[]).append(a)
    c={k:np.concatenate(v) for k,v in col.items()}; near=np.isfinite(c["td"]); print(len(FR),"moments; reports within 90 km of an airport radar",near.sum(),"wet",int((near&T.wet).sum()))
    keep=(c["wx"]>.35)|(c["top"]>=18); V={"base":c["base"],"hsr":c["hsr"],"normal radar, cleaned":np.where(keep,c["nex"],-99),"airport raw":c["td"],"airport, cleaned by the normal one's classes":np.where(keep|(c["wx12"]>.35),c["td"],-99),"airport 1 km mean, cleaned":np.where(keep|(c["wx12"]>.35),c["tdm1"],-99),"stronger of both, cleaned":np.where(keep|(c["wx12"]>.35),np.fmax(c["td"],np.where(keep,c["nex"],-99)),-99)}
    for nm,mask in(("all",near),("airport radar 0.3 km or more lower",near&(c["nexagl"]-c["tdh"]>.3)),("  0.6 km or more lower",near&(c["nexagl"]-c["tdh"]>.6)),("within 50 km",near&(c["tdkm"]<50)),("50 to 90 km",near&(c["tdkm"]>=50)),("normal radar over 60 km away",near&(c["nexkm"]>60)),("moderate or heavy rain near (hsr>=30)",near&(c["hsr"]>=30))):
        w=int((mask&T.wet).sum()); print(f"\n{nm}: {w} wet, {int((mask&~T.wet).sum())} dry")
        if w<15: continue
        C={k:K.curve(T,v,mask) for k,v in V.items()}
        for k in V:
            a=K.at5(C[k],5); o=f"  {k:46s} RIGHT {(a[0][0]+a[1][0])/2:5.1f} rain {a[0][0]:5.1f} dry {a[1][0]:5.1f}"
            if k not in("hsr",):
                e,q=K.even(C[k],C["hsr"],5); o+="  equal false echo vs hsr %+5.1f (%+.1f %+.1f)%s"%((e-q)[0],*K.ci(e-q),K.sure(e-q)); e,q=K.even(C[k],C["normal radar, cleaned"],5); o+="  vs normal cleaned %+5.1f%s"%((e-q)[0],K.sure(e-q))
            print(o)
