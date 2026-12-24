"""One file per radar with what never changes: ../data/tab/<SITE>.bin, 4 planes of 720 x 460 bytes (which of the 6 tilts the ground hides by half or more, share of the lowest beam hidden,
how often it always shows something there, how strong), then the ground's height in metres, 360 x 460 int16. python3 tables.py"""
import json,os,numpy as np,sys,time
sys.argv=[sys.argv[0],"none"]
import importlib.util
src=open("fixagl.py").read().split("p=H+f")[0]; exec(src)
O=H+"/../data/tab"; os.makedirs(O,exist_ok=True); S=json.load(open(H+"/../../stick/radars.json")); B=np.load(H+"/../data/block.npz")["b"]; h=np.load(H+"/../data/habit.npz"); t0=time.time()
for i,(s,_,la,lo,ev) in enumerate(S):
    p=O+f"/{s}.bin"
    if os.path.exists(p): continue
    a=np.radians(np.arange(360)+.5)[:,None]; k=(np.arange(460)+.5)[None]/6371; p1,l1=np.radians(la),np.radians(lo); la2=np.arcsin(np.sin(p1)*np.cos(k)+np.cos(p1)*np.sin(k)*np.cos(a)); lo2=l1+np.arctan2(np.sin(a)*np.sin(k)*np.cos(p1),np.cos(k)-np.sin(p1)*np.sin(la2))
    g=heights(la2.ravel(),lo2.ravel(),8).reshape(360,460); mask=sum((B[i,j]>50).astype(np.uint8)<<j for j in range(6)).astype(np.uint8)
    # like lab2.py: the highest and the mean share within 1 cell are worked out when used
    open(p,"wb").write(mask.tobytes()+B[i,0].astype(np.uint8).tobytes()+h["share"][i].tobytes()+h["usual"][i].tobytes()+g.astype("<i2").tobytes())
    if i%20==0: print(s,"%.0f s"%(time.time()-t0),len(CACHE),"tiles",flush=True)
    if len(CACHE)>900: CACHE.clear()
print("done MB",sum(os.path.getsize(O+"/"+x) for x in os.listdir(O))/1e6)
