import sys; sys.argv=[sys.argv[0],"fresh"]
exec(open("lagread.py").read().split('f=(d.m>=-1)')[0])
def km(m): 
    i=np.flatnonzero(m); return peak(s[i][:,:,3:6].mean((0,2)),D)
print("lead (min after the listed time) | n | error of the place as it was, km -> min | with the 2 minutes | range of the second, min")
for a,b in((-1,2),(2,7),(7,12),(12,17),(17,22),(22,31)):
    m=((d.m>a)&(d.m<=b)).values; v=d.kmm[m].mean(); al=km(m); bs=[]
    by={g:np.flatnonzero(m&(grp==g)) for g in U}
    for _ in range(200):
        i=np.concatenate([by[g] for g in rng.choice(U,len(U))]); bs.append(peak(s[i][:,:,3:6].mean((0,2)),D))
    lo,hi=np.percentile(bs,[2.5,97.5]); print(f"{a}..{b} | {m.sum()} | {al:+.1f} km = {-al/v:+.1f} min too far on | {-al/v-2:+.1f} | {-hi/v-2:+.1f} to {-lo/v-2:+.1f}")
