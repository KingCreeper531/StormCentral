import numpy as np,pandas as pd,warnings;warnings.filterwarnings('ignore')
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler,SplineTransformer
from sklearn.model_selection import GroupKFold
W=__import__('os').environ['EF_DIR']+'/work/'
def table(which):
    s=pd.read_pickle(f'{W}sweeps_{which}.pkl');P=pd.read_json(W+'events.json').set_index('id');P=P[P.fit==(which=='fit')]
    g=s.groupby('id');q=lambda c:g[c].max()
    f=pd.DataFrame({'v2':q('m2'),'v4':q('m4'),'v9':q('m9.3'),'raw9':q('r9.3'),'nrot':q('nrot'),'tds':np.log1p(q('tds')),'top':q('tdstop'),'rho':g.rho5.min(),'app':q('app').clip(0,1),'n':g.size()})
    f['v4b']=g.m4.apply(lambda x:np.sort(x.values)[-2:].mean());f['v2b']=g.m2.apply(lambda x:np.sort(x.values)[-2:].mean())
    f['v4med']=g.m4.median()
    i=s.loc[g.m4.idxmax()].set_index('id');f['km']=i.km;f['hgt']=i.hgt;f['sep']=i.sep
    f['tdsn']=g.tds.apply(lambda x:(x>.5).sum())
    f=f.join(P[['ef','day','w','mins','len_mi','state']],how='inner');f['c']=f.ef.clip(upper=4);return f
def base(X):
    d=pd.DataFrame(index=X.index);d['v4']=X.v4;d['v4b']=X.v4b;d['v2b']=X.v2b;d['v9']=X.v9;d['nrot']=np.sqrt(X.nrot);d['km']=X.km/100;d['km2']=(X.km/100)**2
    d['vk']=X.v4b*X.km/100;d['top']=X.top.clip(upper=8);d['tds']=X.tds;d['rho']=X.rho.clip(.3,1);d['hit']=(X.tds>.4)*1.;d['hk']=d.hit*X.km/100;d['vv']=(X.v4b/40)**2;return d
SETS={'distance':['km','km2'],'vrot':['v4b','vv'],'vrot+dist':['v4b','vv','v2b','km','km2','vk'],'all':['v4b','vv','v2b','v9','nrot','km','km2','vk','top','tds','rho','hit','hk']}
class Ord:
    def __init__(s,cols,C=.1,gb=False):s.cols,s.C,s.gb=cols,C,gb
    def fit(s,X,y,w):
        s.m=[]
        for k in(1,2,3,4):
            m=HistGradientBoostingClassifier(max_depth=3,learning_rate=.04,max_iter=80,min_samples_leaf=30,l2_regularization=5) if s.gb else make_pipeline(StandardScaler(),LogisticRegression(C=s.C,max_iter=2000))
            Z=base(X)[s.cols]
            ww=w/w.mean()
            m.fit(Z,y>=k,**({'sample_weight':ww} if s.gb else {'logisticregression__sample_weight':ww}));s.m.append(m)
        return s
    def predict(s,X):
        Z=base(X)[s.cols];g=np.column_stack([np.ones(len(Z))]+[m.predict_proba(Z)[:,1] for m in s.m]+[np.zeros(len(Z))]);g=np.minimum.accumulate(g,1);return g[:,:-1]-g[:,1:]
def rps(p,y):
    return ((np.cumsum(p,1)-(y[:,None]<=np.arange(5)))[:,:4]**2).sum(1)
def rng(p,a,b):
    c=np.cumsum(p,1);lo=(c>a).argmax(1);hi=(c>=1-b).argmax(1);return np.minimum(lo,hi),np.maximum(lo,hi)
def two(p):
    q=p[:,:-1]+p[:,1:];l=q.argmax(1);return l,l+1
def score(p,lo,hi,y,w,clim,pd_=None):
    A=lambda x,m=None:np.average(x[m],weights=w[m]) if m is not None and m.any() else (np.average(x,weights=w) if m is None else np.nan)
    ins=(y>=lo)&(y<=hi);l2,h2=two(p);i2=(y>=l2)&(y<=h2);R=rps(p,y)
    o=dict(right=A(ins*1.),dumb=A((y<=1)*1.),width=A(hi-lo+1.),strong_weak=A((hi<=1)*1.,y>=3),strong_below3=A((hi<3)*1.,y>=3),sig_in=A(ins*1.,y>=2),weak_strong=A((lo>=2)*1.,y<=1),two=A(i2*1.),two_gain=A(i2*1.)-A((y<=1)*1.),rpss_clim=1-A(R)/A(rps(np.tile(clim,(len(y),1)),y)))
    if pd_ is not None:o['rpss_dist']=1-A(R)/A(rps(pd_,y))
    return o
def oof(F,cols,gb=False,C=.1,reps=3):
    P=np.zeros((len(F),5))
    for r in range(reps):
        d=F.day.astype('category').cat.codes.values;perm=np.random.default_rng(r).permutation(d.max()+1)
        for a,b in GroupKFold(6).split(F,groups=perm[d]):P[b]+=Ord(cols,C,gb).fit(F.iloc[a],F.c.values[a],F.w.values[a]).predict(F.iloc[b])/reps
    return P
