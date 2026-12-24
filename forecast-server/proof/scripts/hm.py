import re; s=open("tools/hours.py").read(); s=s.split("import sys\nfor k,u,F")[0].replace('"hw","hg","hc"','"hw","hm","hg","hc"').replace(',"ft","fw","fc"]',"]")
exec(s)
for nm,f in(("nw+hm",lambda z:[one(z),z["nw"],nn(z["hm"],z["nw"])]),("nw",lambda z:[one(z),z["nw"]])):
    for a,b in B[:6]:
        y=obs(ch,"w",a,b);X=col(ch,f,a,b);ok=np.isfinite(y)&np.isfinite(X).all(1);yt=obs(fi,"w",a,b);Xt=col(fi,f,a,b);o2=np.isfinite(yt)&np.isfinite(Xt).all(1);ii=np.random.default_rng(0).permutation(np.where(o2)[0])[:150000];co=fit.lad(Xt[ii],yt[ii]);print(nm,(a,b),co.round(3),"miss mph",round(abs(X@co-y)[ok].mean()*ev.MPH,3))
