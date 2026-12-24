"""How often does each radar show something at the same place, whatever the weather? Wind farms, ridges and towers do most of the time, rain only a tenth of it.
24 scans per radar at random moments of two years (none within 2 days of a moment used for scoring). No weather report is needed, so a server can learn this by itself.
python3 habit.py -> ../data/habit.npz : share (percent) of the scans with 10 dBZ and more, and the usual dBZ there, per half degree and km"""
import os,sys,json,random,datetime as dt,time,numpy as np
from concurrent.futures import ThreadPoolExecutor
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../stick/code"); sys.path.insert(0,H+"/../../../t"); import l3read as X; from s3 import ls,get,ktime,L3
N=24; S=json.load(open(H+"/../../stick/radars.json")); F=[dt.datetime.strptime(f["time"][:10],"%Y-%m-%d") for r in("stick","stick-reach") for f in json.load(open(H+f"/../../{r}/frames.json"))["frames"]]
r=random.Random(7); T=[]
while len(T)<N:
    t=dt.datetime(2025,1,1)+dt.timedelta(minutes=r.randrange(720*1440))
    if all(abs((t-x).total_seconds())>2*86400+43200 for x in F): T.append(t)
def one(a):
    s,t=a
    try:
        q=ls(L3,f"{s[1:]}_N0B_{t:%Y_%m_%d_%H}")
        if not q: return a,None
        k=min(q,key=lambda x:abs((ktime(x[0])-t).total_seconds())); d=X.read(get(L3+"/"+k[0])); az=(np.arange(720)+.5)/2; D=d["D"][d["lut"][(az*10).astype(int)]][:,:1840]; D=np.where((d["lut"][(az*10).astype(int)]<0)[:,None],0,D); D=np.pad(D,((0,0),(0,1840-D.shape[1]))); m=D.reshape(720,460,4).max(2); return a,m
    except Exception as e: return a,None
if __name__=="__main__":
    c=np.zeros((len(S),720,460),np.uint8); n=np.zeros(len(S),np.uint8); lv=np.zeros((len(S),720,460),np.uint16); ix={s[0]:i for i,s in enumerate(S)}; t0=time.time()
    with ThreadPoolExecutor(8) as ex:
        for t in T:
            for (s,_),m in ex.map(one,[(s[0],t) for s in S]):
                if m is None: continue
                i=ix[s]; hit=m>=86; c[i]+=hit; lv[i]+=np.where(hit,m,0); n[i]+=1
            print(t,"%.0f s"%(time.time()-t0),flush=True)
    share=np.round(100.*c/np.maximum(n,1)[:,None,None]).astype(np.uint8); usual=np.where(c>0,lv/np.maximum(c,1),0).astype(np.uint8); np.savez_compressed(H+"/../data/habit.npz",share=share,usual=usual,n=n); print("MB",os.path.getsize(H+"/../data/habit.npz")/1e6,"scans per radar",n.min(),np.median(n),"processor s",time.process_time())
