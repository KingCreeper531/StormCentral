"""Does the step between two neighbours stay the same for minutes or hours? Same-height places of two radars, scan against scan, both moved to one time. python3 level_time.py"""
import json; from fl import *
a=np.arange(-3.,3,.02); D={}
for e in events():
    P=e.sites
    for i,p in enumerate(P):
        for q in P[i+1:]:
            A,B=e.of(p),e.of(q)
            if len(A)<6 or len(B)<6: continue
            pa,qb=A[0],B[0]; cla=(pa["lat"]+qb["lat"])/2; clo=(pa["lon"]+qb["lon"])/2; lo,la=np.meshgrid(clo+a*1.2,cla+a); k1,z1=polar(pa,la,lo); k2,z2=polar(qb,la,lo); h1,h2=height(pa,k1),height(qb,k2)
            m=(k1<220)&(k2<220)&(k1>25)&(k2>25)&(abs(k1-k2)<40)&(abs(h1-h2)<.25)
            if m.sum()<300: continue
            x1,y1,x2,y2=k1[m]*np.sin(np.radians(z1[m])),k1[m]*np.cos(np.radians(z1[m])),k2[m]*np.sin(np.radians(z2[m])),k2[m]*np.cos(np.radians(z2[m]))
            for s in A:
                c=[t for t in B if abs(t["t"]-s["t"])<240]
                if not c or not s["motion"].get("old"): continue
                t=min(c,key=lambda t:abs(t["t"]-s["t"])); M=motion(s,"field"); 
                if M is None: continue
                u=db(at_xy(s,*back(M,x1,y1,t["t"]-s["t"]))); v=db(at_xy(t,x2,y2)); g=(u>=15)&(v>=15)
                if g.sum()>=120: D.setdefault((e.id,p,q),[]).append((s["t"]/60,float(np.median(v[g]-u[g])),int(g.sum())))
print(len(D),"pairs of neighbours,",len({k[0] for k in D}),"hours")
L={k:np.array(v) for k,v in D.items()}; al=np.concatenate([v[:,1] for v in L.values()]); print("step now, mean size: %.2f dB"%abs(al).mean())
for lo,hi in((3,8),(8,15),(15,25),(25,35),(35,50),(50,90)):
    r=[];s=[]
    for v in L.values():
        for x in v:
            for y in v:
                if lo<=x[0]-y[0]<hi: r.append(abs(x[1]-y[1])); s.append(abs(x[1]))
    if len(r)>20: print("taken from %d to %d min before: step %.2f -> %.2f dB (%d cases)"%(lo,hi,np.mean(s),np.mean(r),len(r)))
r=[];s=[]
for v in L.values():
    for i in range(3,len(v)): r.append(abs(v[i,1]-np.median(v[max(0,i-6):i,1]))); s.append(abs(v[i,1]))
print("taken from the middle of the last 3 to 6 scans: step %.2f -> %.2f dB (%d cases)"%(np.mean(s),np.mean(r),len(r)))
json.dump({"|".join(k):v.tolist() for k,v in L.items()},open(H+"/level_time.json","w"))
