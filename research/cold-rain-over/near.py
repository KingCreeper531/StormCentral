import sys,os,json,subprocess,tempfile,warnings; warnings.filterwarnings('ignore')
sys.path.insert(0,'WORK/cold/research/cold-rain-lead'); F=sys.argv[1]; sys.argv=[sys.argv[0],F]
import count,pandas as pd,numpy as np
from multiprocessing import Pool
L=pd.read_pickle(F+'/looks.pkl'); L=L[(L.kind=='E')&(L.part!='squall')]
def f(x):
    t,g=x; d=count.attr(t)
    with tempfile.TemporaryDirectory() as q:
        json.dump(dict(now=int(t.timestamp()*1000),rows=d.assign(valid=d.valid.dt.strftime("%Y-%m-%dT%H:%M:%SZ")).to_dict("records"),places=g[['la','lo']].to_numpy().tolist()),open(q+'/i','w'),default=str)
        subprocess.run(['node','WORK/cr/near.mjs',q+'/i',q+'/o'],check=True); return g.assign(n=[a[0] for a in json.load(open(q+'/o'))],r=[a[1] for a in json.load(open(q+'/o'))])
G=[x for x in L.groupby('t')]; r=np.random.default_rng(3); G=[G[i] for i in r.choice(len(G),250,replace=False)]
with Pool(4) as p: D=pd.concat(p.map(f,G))
for q in (D,D[D.dbz>=20]): print(len(q),'near',round(100*q.n.mean(),1),'of these mere rain by the list',round(100*q.r[q.n==1].mean(),1),'held now',round(100*(q.n-q.r).mean(),1))
