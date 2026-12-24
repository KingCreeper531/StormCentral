"""Table per radar of what the ground hides: share of the beam cut off (0 to 100 %), for every half degree, every km out to 460, every tilt.
Beam 0.95 degrees wide, 4/3 earth, round cross section; the ground's height from the app's own terrain tiles. python3 block.py -> ../data/block.npz"""
import os,json,time,math,urllib.request,numpy as np
from PIL import Image
from functools import lru_cache
H=os.path.dirname(os.path.abspath(__file__)); DEM=H+"/../../../server/dem"; EL=(.5,.9,1.3,1.8,2.4,3.1); NA,NK=720,460; SUB=4; STEP=.25; KA=4/3*6371.
N0=dl=0
@lru_cache(700)
def tile(z,x,y):
    global dl
    p=f"{DEM}/{z}-{x}-{y}.png"
    try: im=Image.open(p).convert("RGB")
    except Exception:
        import io; dl+=1
        try: im=Image.open(io.BytesIO(urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",timeout=30).read())).convert("RGB")
        except urllib.error.HTTPError: return None
    a=np.asarray(im).astype(np.float32); return a[...,0]*256+a[...,1]+a[...,2]/256-32768
def heights(lat,lon,z):
    n=256*2**z; s=np.sin(lat); X=np.floor((lon/(2*np.pi)+.5)*n).astype(int); Y=np.floor((.5-np.log((1+s)/(1-s))/(4*np.pi))*n).astype(int); o=np.zeros(lat.shape,np.float32); k=(X>>8)*100000+(Y>>8)
    for q in np.unique(k):
        t=tile(z,int(q//100000),int(q%100000)); m=k==q
        if t is not None: o[m]=t[Y[m]&255,X[m]&255]
    return np.maximum(o,0)
def under(y): y=np.clip(y,-1,1); return (y*np.sqrt(1-y*y)+np.arcsin(y)+np.pi/2)/np.pi
if __name__=="__main__":
    S=json.load(open(H+"/../../stick/radars.json")); out=np.zeros((len(S),len(EL),NA,NK),np.uint8); t0=time.process_time(); ns=int(NK/STEP); r=(np.arange(ns)+1)*STEP; az=np.radians((np.arange(NA*2)+.5)*180/NA)
    for i,(sid,_,la,lo,ev) in enumerate(S):
        p1,l1=math.radians(la),math.radians(lo); a=r[None,:]/6371; la2=np.arcsin(np.sin(p1)*np.cos(a)+np.cos(p1)*np.sin(a)*np.cos(az[:,None])); lo2=l1+np.arctan2(np.sin(az[:,None])*np.sin(a)*np.cos(p1),np.cos(a)-np.sin(p1)*np.sin(la2))
        k=int(100/STEP); g=np.concatenate([heights(la2[:,:k],lo2[:,:k],9),heights(la2[:,k:],lo2[:,k:],8)],1)
        for e,el in enumerate(EL):
            b=math.radians(el); mid=ev+22+1000*(KA*math.cos(b)/np.cos(b+r/KA)-KA); f=under((g-mid)/(1000*r*math.tan(math.radians(.475)))); f[:,:4]=0
            f=np.maximum.accumulate(f,1)[:,SUB-1::SUB]; f=(f[0::2]+f[1::2])/2; f=(np.roll(f,1,0)+2*f+np.roll(f,-1,0))/4; out[i,e]=np.round(100*f)
        print(sid,ev,"half gone, share of directions within 230 km:",[round(float((out[i,e,:,230]>50).mean()),2) for e in range(6)],flush=True)
    np.savez_compressed(H+"/../data/block.npz",b=out,el=np.array(EL),sites=[s[0] for s in S]); print("processor s",time.process_time()-t0,"MB",os.path.getsize(H+"/../data/block.npz")/1e6,"tiles fetched",dl)
