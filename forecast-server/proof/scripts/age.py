import json,gzip,numpy as np,ev,prep as P,sys
sys.argv=["x","proof_1_first_mix"]; I=ev.names(["proof_1_first_mix"])
def hourly(d,n,H):
    r=json.loads(gzip.open(f"{d}/{n}.json.gz").read()); o=np.full((P.N,len(H)),np.nan)
    for s,x in enumerate(r):
        a=np.array([np.nan if v is None else v for v in x["t"]],float); i=((H-x["h"])/3600).round().astype(int); ok=(i>=0)&(i<len(a)); o[s,ok]=a[i[ok]]
    return o
S={k:np.zeros(150) for k in("own","mix","best")}; C={k:np.zeros(150) for k in S}
for n in I:
    z=np.load(f"p/{n}.npz"); H=z["H"]; o=ev.hour_obs(z,"t")
    for k,v in(("own",hourly("own",n,H)),("mix",hourly("mix",n,H)),("best",z["bt"])):
        e=abs(v-o)[:,:150]*1.8; S[k]+=np.nansum(e,0); C[k]+=np.isfinite(e).sum(0)
E={k:S[k]/C[k] for k in S}; f={k:np.poly1d(np.polyfit(np.arange(150),E[k],3)) for k in E}   # smooth out the hour of the day
print("miss by lead 1,12,24,48,72:",{k:[round(float(f[k](h)),2) for h in(1,12,24,48,72)] for k in f})
for w in(24,48):
    for A in(0,3,6,9,12,18,24,36,48): print(f"next {w} h, run {A} h older than tested: own {f['own'](np.arange(w)+A).mean():.2f}  mix {f['mix'](np.arange(w)).mean():.2f}  best match {f['best'](np.arange(w)).mean():.2f}")
