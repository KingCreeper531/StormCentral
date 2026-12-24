# All runs together: the lead over "nothing moves", with the range drawn over whole runs, as moments of one evening are alike.
import json,glob,numpy as np
rng=np.random.default_rng(1); csi=lambda s:s[0]/max(1,sum(s)); F=sorted(glob.glob('results/*.json')); D=[[r for r in json.load(open(f)) if r['est']] for f in F]
for f,d in zip(F,D): print(f,len(d),'rainy moments')
for th in (20,35):
  for l in (15,30,45,60):
    G=[np.array([(csi(s[:3]),csi(s[3:])) for r in d for s in [r['c'][f'{l}/{th}']] if sum(s)>=50]) for d in D]; G=[g for g in G if len(g)]
    A=np.concatenate(G); b=[np.diff(np.concatenate([G[i] for i in rng.integers(0,len(G),len(G))]).mean(0))[0]*-1 for _ in range(2000)]
    print(f'>={th} dBZ +{l}: {A[:,0].mean():.3f} / {A[:,1].mean():.3f}  lead {A[:,0].mean()-A[:,1].mean():+.3f} [{np.percentile(b,2.5):+.3f},{np.percentile(b,97.5):+.3f}]  runs ahead {sum(g[:,0].mean()>g[:,1].mean() for g in G)}/{len(G)}')
