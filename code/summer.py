"""Why is NOAA's base map ahead from May to September? Learning moments only."""
import sys,json,os; sys.path.insert(0,"code"); import numpy as np; from score import moment
d=sys.argv[1]; F=[f for f in json.load(open("data/train.json"))["frames"] if os.path.exists(f"{d}/{f['id']}.st") and f["id"][2:4] in("05","06","07","08","09")]; R=[moment(f["id"],d,["v2"]) for f in F]; print(len(R),"moments")
c=lambda k:np.concatenate([r[k] for r in R]); wet,rk,inten,near=c("wet"),c("rk"),c("inten"),c("near"); b=np.concatenate([r["V"]["NOAA base"] for r in R]); h=np.concatenate([r["V"]["NOAA lowest"] for r in R]); o=np.concatenate([r["V"]["v2"] for r in R])
for nm,m in [("all",rk>=0),("0-50 km",rk<50),("50-100",(rk>=50)&(rk<100)),("100-150",(rk>=100)&(rk<150)),("150-200",(rk>=150)&(rk<200)),("200+",rk>=200)]:
    for cut in(5,15): w,x=wet&m,~wet&m; print("%-8s %2d dBZ wet %4d seen base/lowest/ours %s | dry shown %s"%(nm,cut,w.sum()," ".join("%.0f"%(100*(v[w]>=cut).mean()) for v in(b,h,o))," ".join("%.1f"%(100*(v[x]>=cut).mean()) for v in(b,h,o))))
for i in range(1,4): w=wet&(inten==i); print("rain strength",i,w.sum()," ".join("%.0f"%(100*(v[w]>=15).mean()) for v in(b,h,o)))
w=wet&(b>=15)&(o<15); print("base sees 15+, ours doesn't:",w.sum(),"of",wet.sum(),"| ours there: nothing %d, 5-15 %d"%((o[w]<5).sum(),(o[w]>=5).sum()),"| base there, middle: %.0f dBZ"%np.median(b[w]),"| lowest also doesn't:",(h[w]<15).sum()); w=wet&(o>=15)&(b<15); print("the other way:",w.sum())
