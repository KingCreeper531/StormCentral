"""Which simple change of ours would close the summer gap? Learning moments only. Score = (rain seen + dry empty)/2, dry weighted by each moment's rain, as in the exam."""
import sys,json,os,gzip; sys.path.insert(0,"code"); import numpy as np,noaa; from scipy import ndimage as nd; from concurrent.futures import ProcessPoolExecutor
from score import moment
def one(i):
    r=moment(i,"maps/S",["v2","plain","farm","v2+still"]); g=noaa.lev(np.fromfile(f"maps/S/{i}.v2.grid",np.uint8).reshape(3500,7000)); b=noaa.read(f"raw/{i}/base.gz"); j=np.rint((54.995-r["la"])*100).astype(int); k=np.rint((r["lo"]+129.995)*100).astype(int); ok=(j>8)&(k>8)&(j<3490)&(k<6990); V=r["V"]
    own=~np.isnan(g); s=np.where(own,g,b); W={n:np.full(len(j),-99.) for n in("grid","max1","max2","max3","mean1","p75_2","base mean1")}
    z=lambda x:10**(np.maximum(x,-10)/10)
    for q in np.flatnonzero(ok):
        c=lambda a,n:a[j[q]-n:j[q]+n+1,k[q]-n:k[q]+n+1]
        W["grid"][q]=s[j[q],k[q]]; W["max1"][q]=c(s,1).max(); W["max2"][q]=c(s,2).max(); W["max3"][q]=c(s,3).max(); W["mean1"][q]=10*np.log10(z(c(s,1)).mean()); W["p75_2"][q]=np.percentile(c(s,2),75); W["base mean1"][q]=10*np.log10(z(c(b,1)).mean())
    o=V["v2"]; B=V["NOAA base"]; V.update(W); V["max(ours, base-3)"]=np.maximum(o,B-3); V["mean of the two"]=10*np.log10((z(o)+z(B))/2); V["base where ours has 5+ within 2 km"]=np.where(W["max2"]>=5,np.maximum(o,B),o); V["base where ours has 5+ within 3 km"]=np.where(W["max3"]>=5,np.maximum(o,B),o)
    return dict(wet=r["wet"],V=V,rk=r["rk"])
if __name__=="__main__":
    ids=open("data/S.ids").read().split()
    with ProcessPoolExecutor(4) as ex: R=list(ex.map(one,ids))
    rng=np.random.default_rng(1); w=rng.multinomial(len(R),np.ones(len(R))/len(R),1000); 
    for nm,m in(("everywhere",lambda r:r["rk"]>=0),("within 50 km",lambda r:r["rk"]<50)):
        print(nm); wn=np.array([(r["wet"]&m(r)).sum() for r in R],float)
        for cut in(5,15):
            S={}
            for n in R[0]["V"]:
                a=np.array([(r["V"][n][r["wet"]&m(r)]>=cut).sum() for r in R],float); f=np.array([(r["V"][n][~r["wet"]&m(r)]>=cut).mean() for r in R]); t=lambda W:(50*(W@a)/(W@wn)+50*(1-(W@(f*wn))/(W@wn))); S[n]=(t(np.ones((1,len(R))))[0],t(w),100*a.sum()/wn.sum(),100*(f*wn).sum()/wn.sum())
            for n,x in S.items(): d=x[1]-S["NOAA base"][1]; print("  %2d dBZ %-36s %.1f  seen %.0f dry shown %.1f | minus base %+.1f (%+.1f to %+.1f)"%(cut,n,x[0],x[2],x[3],x[0]-S["NOAA base"][0],*np.percentile(d,[2.5,97.5])))
