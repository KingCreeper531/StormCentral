"""Levels learned from the scan before, used on the scan now. python3 level_use.py  -> offsets/<frame>.json (dB to add, a radar)"""
import json,glob,os,numpy as np, level as L
H=L.H; O={os.path.basename(f)[:-5]:json.load(open(f)) for f in glob.glob(H+"/pairs_old/*.json")}; N=dict(L.F); os.makedirs(H+"/offsets",exist_ok=True); R=[]
for lam in (300.,1000.):
    r=[]
    for n in sorted(O):
        if n not in N or not O[n]: continue
        L.F[n]=O[n]; b=L.solve([n],lam); L.F[n]=N[n]; q=np.array(list(b.values())); r.append((L.steps(n),L.steps(n,b),abs(q).mean(),abs(q).max(),len(O[n])))
        old=[(abs(N[n][k]["mv"][0]),abs(N[n][k]["mv"][0]-O[n][k]["mv"][0])) for k in N[n] if k in O[n]]; r[-1]+=tuple(np.mean(old,0))
        # big steps only: 3 dB and more
        w=[(abs(v["mv"][0]),abs(v["mv"][0]-(b.get(k.split("-")[0],0)-b.get(k.split("-")[1],0)))) for k,v in N[n].items()]; r[-1]+=(100*np.mean([x>=3 for x,_ in w]),100*np.mean([y>=3 for _,y in w]))
        if lam==300: json.dump({k:float(np.clip(v,-4,4)) for k,v in b.items()},open(f"{H}/offsets/{n}.json","w")); print(n,"step %.2f -> %.2f dB, offsets middle size %.1f, largest %.1f, %d pairs; pair by pair %.2f -> %.2f; steps of 3 dB and more %.0f%% -> %.0f%%"%r[-1])
    print("pull",lam,"all: step %.2f -> %.2f dB, smaller in %d of %d; steps of 3 dB and more %.0f%% -> %.0f%%"%(np.mean([x[0] for x in r]),np.mean([x[1] for x in r]),sum(x[1]<x[0] for x in r),len(r),np.mean([x[-2] for x in r]),np.mean([x[-1] for x in r])))
