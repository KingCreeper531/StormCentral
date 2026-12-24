"""How the frozen total does where the next volunteer is far away: in each round nothing within R km of the checked place may be used."""
import sys; sys.path.insert(0,"."); from rain_score import *
P2,RO="MultiSensor_QPE_24H_Pass2","RadarOnly_QPE_24H"; D=[load(d) for d,s in json.load(open(G+"days.json"))]
def kr(d,base,use,at,R,L=40,a=.25,near=16,nug=.6):
    t=cKDTree(d["P"][use]); r,j=t.query(d["P"][at],k=200); res=np.log((d["g"][use]+a)/(base[use]+a)); out=base[at].copy()
    for i in range(len(at)):
        q=j[i][r[i]>=R][:near]; rr=r[i][r[i]>=R][:near]
        if not len(q) or rr[0]>150: continue
        X=d["P"][use][q]; K=np.exp(-np.sqrt(((X[:,None]-X[None])**2).sum(-1))/L)+nug*np.eye(len(q)); w=np.linalg.solve(K,np.exp(-rr/L)); out[i]=max((base[at[i]]+a)*np.exp(np.clip((w*res[q]).sum(),-2,2))-a,0)
    return out
for R in (10,20,40):
    E={k:[] for k in("NOAA 2nd","ours + gauges","ours+NOAA both + gauges")}
    for d in D:
        at=np.flatnonzero(d["test"]); at=at[(d["g"][at]>=.05)|(d["N"][P2][at]>=.05)|(d["ours"][at]>=.05)][::3]; use=np.flatnonzero(~d["test"]); g=d["g"][at]; b=(d["ours"]+d["N"][RO]+d["N"][P2])/3; m={"NOAA 2nd":d["N"][P2][at],"ours + gauges":kr(d,d["ours"],use,at,R),"ours+NOAA both + gauges":kr(d,b,use,at,R)}; k=np.any([v>=.05 for v in m.values()],0)|(g>=.05)
        for n in m: E[n].append(np.abs(m[n]-g)[k]*MM)
    base=[x.mean() for x in E["NOAA 2nd"]]; print(f"nothing nearer than {R} km:"," | ".join(f"{n} {np.concatenate(v).mean():.2f} mm (better on {sum(x.mean()<b for x,b in zip(v,base))} of 16 days)" for n,v in E.items()),flush=True)
d=D[2]; t=cKDTree(d["P"][~d["test"]]); r=t.query(d["P"][d["test"]])[0]; print("distance from a checked place to the next used gauge: middle",np.median(r).round(1),"km, 90%",np.percentile(r,90).round(1))
