"""A small made-up world: does dividing by tomorrow hide a real effect once the storm itself wets the ground?
Places in regions whose storminess lasts some days; wet ground multiplies the odds of the first storm by R."""
import numpy as np
def world(R, wetS, wetO, days=6000, n=61, seed=1, persist=.8, amp=.9):
    """R true effect; after a day the storm's place is wet with chance wetS, a rival with about wetO (both open-day measurements)"""
    g=np.random.default_rng(seed); L=np.log; nreg=6; reg=np.arange(n)%nreg; Z=g.normal(size=nreg); wet=np.zeros((days,n),bool); st=np.zeros(days,int)
    for d in range(days):
        if d: Z=persist*Z+np.sqrt(1-persist**2)*g.normal(size=nreg)
        w=wet[d-1] if d else np.zeros(n,bool); u=amp*Z[reg]+L(R)*w; s=np.argmax(u+g.gumbel(size=n)); st[d]=s
        # rain of the day at the other places: same weather, and wet ground helps there too
        o=L(wetO/(1-wetO))-amp**2/2+amp*Z[reg]+L(R)*w; wet[d]=g.random(n)<1/(1+np.exp(-o)); wet[d,s]=g.random()<wetS
    def lor(W):   # matched odds ratio by one covariate
        b=0.
        for _ in range(30):
            p=np.where(W,np.exp(b),1.); p/=p.sum(1,keepdims=True); m=(p*W).sum(1); b+=(W[np.arange(len(W)),S]-m).sum()/(m*(1-m)).sum()
        return b
    S=st[1:-1]; y=lor(wet[:-2]); t=lor(wet[2:]); return np.exp(y),np.exp(t),np.exp(y-t)
for wetS in (.095,.262,.5,.9):
    for R in (1,1.25,1.6,2):
        r=np.array([world(R,wetS,.095,seed=q) for q in range(4)]); m=r.mean(0); print(f'storm place wet {wetS:.2f} true {R:.2f}: yesterday {m[0]:.2f} tomorrow {m[1]:.2f} divided {m[2]:.2f} (runs {r[:,2].min():.2f} to {r[:,2].max():.2f})',flush=True)
