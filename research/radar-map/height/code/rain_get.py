"""One day's hourly radar rain (DAA) at every gauge: the four best radars for each place, 28 hours. -> ../data/g/daa_<day>.npz, and NOAA's totals there."""
import sys,json,math; sys.path.insert(0,"."); from s3 import *; import l3p,mrms,numpy as np,os
from concurrent.futures import ThreadPoolExecutor
G="../data/g/"; ST=[n[4:-5] for n in sorted(os.listdir(G)) if n.startswith("net_")]
P={}; 
for n in ST:
    for k,v in json.load(open(G+f"net_{n}.json")).items(): P[k]=v
ID=sorted(P); LA=np.array([P[i][0] for i in ID]); LO=np.array([P[i][1] for i in ID]); ok=(LA>24)&(LA<49.6)&(LO>-125.5)&(LO<-66); ID=[i for i,o in zip(ID,ok) if o]; LA=LA[ok]; LO=LO[ok]
RS=json.load(open("../../stick/radars.json")); KA=4/3*6371.
def polar(la0,lo0):
    p1=math.radians(la0); p2=np.radians(LA); dl=np.radians(LO-lo0); a=np.sin((p2-p1)/2)**2+math.cos(p1)*np.cos(p2)*np.sin(dl/2)**2; return 12742*np.arcsin(np.sqrt(a)),(np.degrees(np.arctan2(np.sin(dl)*np.cos(p2),math.cos(p1)*np.sin(p2)-math.sin(p1)*np.cos(p2)*np.cos(dl)))+360)%360
def best():
    H=[];D=[];A=[]
    for r in RS: s,a=polar(r[2],r[3]); e=math.radians(.5); h=KA*math.cos(e)/np.cos(e+s/KA)-KA+r[4]/1000; h[s>229]=1e9; H.append(h);D.append(s);A.append(a)
    H=np.array(H);D=np.array(D);A=np.array(A); o=np.argsort(H,0)[:4]; t=np.take_along_axis; return o,t(H,o,0),t(D,o,0),t(A,o,0)
def main(day,noaa=True):
    T=dt.datetime.fromisoformat(day); hrs=[T-dt.timedelta(hours=12)+dt.timedelta(hours=k) for k in range(28)]; o,H,D,A=best(); V=np.full((28,4,len(ID)),np.nan,np.float32); size=[0,0]
    def one(ri):
        r=RS[ri]; s=r[0][1:]; keys=[]
        for d in (T-dt.timedelta(days=1),T): keys+=[k for k,m,z in ls(L3,f"{s}_DAA_{d:%Y_%m_%d}")]
        kt=[(dt.datetime.strptime(k[-19:],"%Y_%m_%d_%H_%M_%S"),k) for k in keys]; res=[]
        for hi,h in enumerate(hrs):
            c=[(abs((t-h).total_seconds()+300),k) for t,k in kt if abs((t-h).total_seconds()+300)<900]
            if not c: continue
            try: b=get(L3+"/"+min(c)[1])
            except Exception as e: continue
            try: d=l3p.read(b)
            except ValueError: d=dict(D=np.zeros((360,920),np.uint8),offset=0,scale=1)     # 'nothing fell' comes as a line of text
            except Exception: continue
            size[0]+=len(b); size[1]+=1; res.append((hi,d))
        out=[]
        for q in range(4):
            j=np.flatnonzero((o[q]==ri)&(H[q]<1e8))
            if not j.size: continue
            g=(D[q,j]/.25).astype(int); a=A[q,j].astype(int)%360
            for hi,d in res:
                if d["D"].shape[1]<900: continue
                X=np.pad(d["D"],((0,0),(1,3))).astype(np.float32); v=np.where(X>0,(X-d["offset"])/d["scale"]*.01,0); v=sum(v[(a+u)%360,np.clip(g+1+w,0,X.shape[1]-1)] for u in(0,) for w in(-1,0,1))/3; out.append((hi,q,j,v))
        return out
    with ThreadPoolExecutor(6) as ex:
        for out in ex.map(one,range(len(RS))):
            for hi,q,j,v in out: V[hi,q,j]=v
    N={}
    if noaa:
        for p in ("RadarOnly_QPE_24H_00.00","MultiSensor_QPE_24H_Pass1_00.00","MultiSensor_QPE_24H_Pass2_00.00"):
            for e in (11,12,13,14,15):
                f=mrms.newest(p,T+dt.timedelta(hours=e),slack=2)
                if not f: continue
                v,la,lo,st=mrms.read(get(MR+"/"+f[0])); y=np.clip(np.round((la-LA)/st).astype(int),0,v.shape[0]-1); x=np.clip(np.round((LO-lo)/st).astype(int),0,v.shape[1]-1); N[p.split("_00")[0]+f"_{e}"]=v[y,x]
    np.savez_compressed(G+f"daa_{day}.npz",V=V,H=H.astype(np.float32),D=D.astype(np.float32),o=o.astype(np.int16),ID=np.array(ID),LA=LA,LO=LO,**N); print(day,"files",size[1],"MB",round(size[0]/1e6),"hours with data",np.isfinite(V[:,0]).mean().round(3),"noaa",len(N),flush=True)
if __name__=="__main__":
    for d in sys.argv[1:]:
        if not os.path.exists(G+f"daa_{d}.npz"): main(d)
