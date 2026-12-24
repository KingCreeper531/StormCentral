# "can't tell" gate, small model. Scored once.
from pmodel import *;import json
from sklearn.model_selection import cross_val_predict
s,X=data(['dino']);N=pd.DataFrame(json.load(open('neg.json'))).drop_duplicates('id');z=np.load('neg/emb.npz');E=pd.DataFrame(normalize(z['e']),index=z['ids']);N=N[N.id.isin(E.index)].reset_index(drop=True);XN=E.loc[N.id].values
new=N.kind.str.startswith('X ').values;r=np.random.default_rng(5).random(len(N))<.5;tr=~new&r
f=s.fit.values;A=np.vstack([X[f],XN[tr]]);y=np.r_[np.ones(f.sum()),np.zeros(tr.sum())]
m=make_pipeline(StandardScaler(),LogisticRegression(C=.001,class_weight='balanced',max_iter=500));grp=np.r_[s.g[f].values,-1-np.arange(tr.sum())]
# threshold from the fit side only: refuse at most 10 % of buildings EF1+
q=cross_val_predict(m,A,y,groups=grp,cv=GroupKFold(5),method='predict_proba')[:f.sum(),1];sf=s[f];b=~sf.kind.isin(['tree','pole','other']).values;t=np.quantile(q[b&(sf.c>=1).values],.10);print('threshold',t.round(3))
m.fit(A,y);p=m.predict_proba(XN)[:,1]<t;N['no']=p
print('(a) unseen pictures of known kinds',(~new&~r).sum(),p[~new&~r].mean().round(3));print('(b) kinds never seen',new.sum(),p[new].mean().round(3));print(N[~tr].groupby('kind').no.agg(['mean','size']).round(2))
h=s[~f];ph=m.predict_proba(X[~f])[:,1]<t;b=~h.kind.isin(['tree','pole','other']).values;c=h.c.values
print('survey photos refused: buildings EF1+',ph[b&(c>=1)].mean().round(3),(b&(c>=1)).sum(),'EF3+',ph[c>=3].mean().round(3),'trees',ph[(h.kind=='tree').values].mean().round(3),'EF0',ph[c==0].mean().round(3))
w=EF(.0007).fit(X[f],s.c.values[f],s.w.values[f]).predict(XN);lo,hi=rng(w,.25,.06);print('without a gate, free pictures told EF2 or more possible',(hi[~tr]>=2).mean().round(3),'at least EF1',(lo[~tr]>=1).mean().round(3))
