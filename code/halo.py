"""Where may weak echo be lifted? On the learning moments, storms the trees never saw."""
import sys,json,numpy as np; sys.path.insert(0,"code"); from train import *; import gzip,noaa
I=ids("all"); X,Y,W,G,T=load(I); P=np.load("data/P_withForecast_all.npy"); Q=np.load("data/P_without_all.npy"); assert len(P)==len(Y); g=lambda n:X[:,(BASE+FC).index(n)]
raw=X[:,-2]; s1=g("seen1"); st=T==0; near=np.zeros(len(Y),bool); HS=np.full(len(Y),-99.); BA=HS.copy(); code=np.empty(len(Y),"U1")
KM=lambda a,b,A,B:12742*np.arcsin(np.sqrt(np.sin(np.radians(A-a)/2)**2+np.cos(np.radians(a))*np.cos(np.radians(A))*np.sin(np.radians(B-b)/2)**2)); o=0
for n,i in enumerate(I):
    d=json.load(open(f"pts/{i}.json")); m=np.fromfile(f"pts/{i}.f32","<f4").reshape(-1,d["W"]); z=np.load(f"pts/{i}.npz"); ok=np.isfinite(m[:,d["names"].index("radar")])&((z["kind"]<2)|z["dry"]); la,lo=z["la"][ok],z["lo"][ok]; k=slice(o,o+ok.sum()); w=Y[k]&(T[k]==0); nd=np.full(len(la),1e9)
    for a,b in zip(la[w],lo[w]): nd=np.minimum(nd,KM(a,b,la,lo))
    near[k]=~Y[k]&(T[k]==0)&(nd<=40); q=noaa.at(noaa.read(f"raw/{i}/hsr.gz"),la,lo); HS[k]=np.where(q<-90,-99,q); q=noaa.at(noaa.read(f"raw/{i}/base.gz"),la,lo); BA[k]=np.where(q<-90,-99,q); code[k]=z["code"][ok]; o+=ok.sum()
np.savez("data/halo.npz",near=near,HS=HS,BA=BA,code=code)
def sc(v,c=5):
    w=st&Y; d=st&~Y; dw=W*d; e=100*(1-(dw*(v>=c)).sum()/dw.sum()); r=100*(v[w]>=c).mean(); return "score %.1f seen %.1f empty %.1f | near rain empty %.1f | snow %.1f | clear places %.2f farms %.2f"%((r+e)/2,r,e,100*(v[near]<c).mean(),100*(v[w&(code=='s')]>=c).mean(),100*(v[T==1]>=c).mean(),100*(v[T==2]>=c).mean())
if __name__=="__main__":
    print("base",sc(BA)); print("hsr",sc(HS)); print("15: base",sc(BA,15)); print("15: hsr",sc(HS,15)); some=s1>-9.99
    for p0 in(.75,.8,.85,.9):
        for p1 in(.8,.85,.9,.93,.96):
            if p1<p0: continue
            v=np.where((P>=p0)&some&(raw>=5),raw,np.where((P>=p1)&some,np.maximum(raw,6),-99)); print("show %.2f lift %.2f"%(p0,p1),sc(v))
    for a in(-8,-5,-2,0,2): p0=.8; v=np.where((P>=p0)&some&(raw>=5),raw,np.where((P>=p0)&(s1>=a),np.maximum(raw,6),-99)); print("lift from a mean of",a,sc(v))
