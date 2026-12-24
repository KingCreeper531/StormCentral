from pmodel import *;import sys,re
src=open('datpick.py').read().split("print(n,'groups'")[0];exec(src)   # same grouping and split as before
al=[]
for n in('dino','clip'):
    z=[np.load(f) for f in sorted(glob.glob(f'dat/emb_{n}_*.npz')+glob.glob(f'dat/new_{n}_*.npz'))];e=pd.DataFrame(normalize(np.concatenate([a['e'] for a in z])),index=np.concatenate([a['ids'] for a in z]));al.append(e[~e.index.duplicated()])
old=pd.read_pickle('dat/pick.pkl').set_index('objectid');assert (d.set_index('objectid').loc[old.index].fit==old.fit).all()
D=d[d.fit&d.objectid.isin(al[0].index)&d.objectid.isin(al[1].index)].reset_index(drop=True);N=d.c.value_counts();D['w']=D.c.map(N/D.c.value_counts());y=D.c.values;w=D.w.values;cl=np.bincount(y,w,5)/w.sum();print('fit photos',len(D),np.bincount(y),'groups',D.g.nunique())
from joblib import Parallel,delayed
sets={'small':al[0].loc[D.objectid].values};sets['small+CLIP']=np.hstack([sets['small'],al[1].loc[D.objectid].values])
def run(nm,n,r):
    X=sets[nm];p=np.zeros((len(D),5));rg=np.random.default_rng(r)
    for a,b in folds(D):
        # whole tornadoes are added until n photos are in
        g=rg.permutation(D.g.values[a].copy());u=pd.unique(g);sz=pd.Series(D.g.values[a]).value_counts().loc[u].cumsum();k=set(sz.index[sz<=n]) if n<len(a) else set(u);a=a[np.isin(D.g.values[a],list(k))]
        m=EF(.0007).fit(X[a],y[a],w[a])
        q=np.zeros((len(b),5));q[:,m.m.classes_]=m.m.predict_proba(X[b])*m.r[m.m.classes_];p[b]=q/q.sum(1,keepdims=True)
    s=score(p,*rng(p,.25,.06),y,w,cl);return nm,n,s
J=Parallel(4)(delayed(run)(nm,n,r) for nm in sets for n in(400,800,1600,99999) for r in range(3))
q=pd.DataFrame([dict(model=a,n=min(b,int(len(D)*.8)),**c) for a,b,c in J]).groupby(['model','n'])[['two_gain','rpss_clim','right','width','strong_weak','strong_below3']].mean();print(q.round(3))
