"""What one live step of path 2 costs: 90 minutes of a big open day (2025-04-02, 22 to 23:30 UTC), one process, one thread of arithmetic."""
import os,sys,time,resource
for k in ("OMP_NUM_THREADS","NUMBA_NUM_THREADS"): os.environ[k]="1"
sys.path.insert(0,sys.argv[1])
import re,fields as F
D=F.Day("2025-04-02")
x={}
for f,p in F.FIELDS.items():
    t=F.get(F.BUCKET+"/",params={"list-type":2,"prefix":f"CONUS/{p}/20250402/"}).text
    s=[int(v) for v in re.findall("<Size>(\\d+)",t)]
    x[f]=(len(D.files[f]),sum(s)/len(s)/1e6)
print({f:(n,round(m,2)) for f,(n,m) in x.items()},"MB each; a day of 360 steps:",round(sum(m for _,m in x.values())*360),"MB")
import numpy as np
print("upload after the grid's time, s: middle, 90%:",{f:[round(v) for v in np.percentile([u-t for t,u,_ in D.files[f]],[50,90])] for f in F.FIELDS})
past=F.deque(maxlen=10); T=D.b+10*3600; dl=calc=dec=0; c=[]
F.run("2025-04-02",T-1200,T-900)
for t,files in D.steps(T,T+5400):
    a=time.time(); raw={f:F.get(f"{F.BUCKET}/{v[2]}").content for f,v in files.items() if v}; dl+=time.time()-a
    u=time.process_time(); g={f:(F.Shear(r) if f in("ll","ml") else F.coarse(r,f)) for f,r in raw.items()}
    q,k=F.step(t,0,g,list(past),t); past.append(k); c.append(time.process_time()-u); n=0 if q is None else len(q)
print("steps",len(c),"cpu s a step mean/max",round(np.mean(c),1),round(max(c),1),"download s a step",round(dl/len(c),1),"places last step",n,"peak memory MB",resource.getrusage(resource.RUSAGE_SELF).ru_maxrss//1024)
