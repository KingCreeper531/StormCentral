import pickle,sys,numpy as np,pandas as pd
D,C,o=pickle.load(open(sys.argv[1]+".lag","rb")); s=np.stack([x["s"] for x in o]); d=pd.DataFrame([{k:v for k,v in x.items() if k!="s"} for x in o]); d["kmm"]=d.kt*1.852/60
def peak(y,x):
    i=int(np.argmax(y)); 
    if 0<i<len(x)-1: a,b,c=y[i-1],y[i],y[i+1]; return x[i]+.5*(a-c)/(a-2*b+c)*(x[1]-x[0])
    return x[i]
grp=(d.day+d.radar).values; U=np.unique(grp); rng=np.random.default_rng(1)
def est(m,label):
    m=np.asarray(m); 
    if m.sum()<150: return
    q=lambda idx: peak(s[idx][:,:,3:6].mean((0,2)),D)
    al=q(np.flatnonzero(m)); ac=peak(s[m][:,10:15,:].mean((0,1)),C); v=d.kmm[m].mean()
    by={g:np.flatnonzero(m&(grp==g)) for g in U}; bs=[]
    for _ in range(200):
        i=np.concatenate([by[g] for g in rng.choice(U,len(U))]); 
        if len(i): bs.append(q(i))
    lo,hi=np.percentile(bs,[2.5,97.5]); print(f"{label:34s} n {m.sum():6d}  along {al:+.1f} km ({lo:+.1f} to {hi:+.1f})  across {ac:+.1f}  speed {v:.2f} km/min  => {-al/v:+.1f} min ({-hi/v:+.1f} to {-lo/v:+.1f})")
f=(d.m>=-1)&(d.m<=1); est(np.ones(len(d),bool),"all scans"); est(f,"the round's own lowest scan")
for a,b in((1,4),(4,7),(7,10),(10,14)): est((d.m>a)&(d.m<=b),f"scans {a} to {b} min later")
for a,b in((10,15),(15,20),(20,30),(30,40),(40,50),(50,90)): est((d.kt>=a)&(d.kt<b),f"speed {a}-{b} kt")
for a,b in((0,8),(8,14),(14,20),(20,60)): est((d.hgt>=a)&(d.hgt<b),f"strongest {a}-{b} kft up")
for a,b in((30,60),(60,100),(100,140)): est((d.rng>=a)&(d.rng<b),f"range {a}-{b} km")
for a,b in((3,5),(5,6.2),(6.2,8)): est((d.vol>=a)&(d.vol<b),f"rounds of {a}-{b} min")
low=(d.hgt<10); 
for a,b in((10,20),(20,30),(30,45),(45,90)): est(low&(d.kt>=a)&(d.kt<b),f"low core, {a}-{b} kt")
