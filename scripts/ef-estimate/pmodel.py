import numpy as np,pandas as pd,glob,warnings;warnings.filterwarnings('ignore')
from sklearn.linear_model import LogisticRegression,Ridge
from sklearn.preprocessing import StandardScaler,normalize
from sklearn.pipeline import make_pipeline
from sklearn.model_selection import GroupKFold
from model import rps,rng,two,score
KINDS=['tree','house','mobile home','farm building','other building','pole','other']
def data(names):
    s=pd.read_pickle('dat/pick.pkl');M=pd.read_pickle('dat/meta.pkl');X=None
    for n in names:
        z=[np.load(f) for f in sorted(glob.glob(f'dat/emb_{n}_*.npz'))];e=pd.DataFrame(normalize(np.concatenate([a['e'] for a in z])),index=np.concatenate([a['ids'] for a in z]));e.columns=[f'{n}{i}' for i in e.columns];X=e if X is None else X.join(e,how='inner')
    s=s[s.objectid.isin(X.index)].copy();tot=s.groupby('c').w.first()*pd.read_pickle('dat/pick.pkl').c.value_counts();s['w']=s.c.map(tot/s.c.value_counts());return s.reset_index(drop=True),X.loc[s.objectid].values
def lr(C):return make_pipeline(StandardScaler(),LogisticRegression(C=C,max_iter=300))
class EF:
    def __init__(s,C):s.C=C
    def fit(s,X,y,w):
        # class-balanced fit, then the chances are put back to the natural mix
        s.m=lr(s.C).fit(X,y);s.r=np.bincount(y,w,5)/np.bincount(y,minlength=5);return s
    def predict(s,X):p=s.m.predict_proba(X)*s.r;return p/p.sum(1,keepdims=True)
def folds(d,k=5):return GroupKFold(k).split(d,groups=d.g)
def dod_known(d,X,a,b,al):
    out=np.zeros(len(b));base=np.zeros(len(b));da=d.iloc[a];db=d.iloc[b]
    for t in db.damage_txt.unique():
        i=(da.damage_txt==t).values;j=(db.damage_txt==t).values
        base[j]=np.round(np.median(da.dod[i])) if i.any() else np.median(da.dod)
        if i.sum()<40:out[j]=base[j];continue
        out[j]=np.round(make_pipeline(StandardScaler(),Ridge(al)).fit(X[a][i],da.dod.values[i]).predict(X[b][j]))
    return out,base
def recall(y,p):return {k:round(float((p[y==k]==k).mean()),2) for k in KINDS if (y==k).any()}
