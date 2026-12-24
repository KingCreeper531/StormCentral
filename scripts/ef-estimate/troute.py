# EF through "what was hit" and "how badly": p(EF)=sum p(kind+degree | photo) * share of EF for that kind and degree in the fit tornadoes
from pmodel import *
d,X=data(['dino','clip']);i=d.fit.values;d=d[i].reset_index(drop=True);X=X[i];y=d.c.values;w=d.w.values;cl=np.bincount(y,w,5)/w.sum()
lab=(d.kind+'|'+d.dod.astype(int).astype(str));n=lab.value_counts();lab=lab.where(lab.map(n)>=12,d.kind+'|rare').values
p=np.zeros((len(d),5))
for a,b in folds(d):
    m=lr(.001).fit(X[a],lab[a]);r=pd.Series(w[a]).groupby(lab[a]).sum()/pd.Series(lab[a]).value_counts();q=m.predict_proba(X[b])*r[m.classes_].values;q/=q.sum(1,keepdims=True)
    T=np.stack([(np.bincount(y[a][lab[a]==k],w[a][lab[a]==k],5)+cl*2*w.mean())/(w[a][lab[a]==k].sum()+2*w.mean()) for k in m.classes_]);p[b]=q@T
print('through kind+degree',{k:round(float(v),3) for k,v in score(p,*rng(p,.25,.06),y,w,cl).items()})
# ceiling: the surveyor's own kind and degree looked up in the table
T=pd.crosstab(lab,y,w,aggfunc='sum').fillna(0);T=T.div(T.sum(1),axis=0);print('surveyor kind+degree known (upper limit)',{k:round(float(v),3) for k,v in score(T.loc[lab].values,*rng(T.loc[lab].values,.25,.06),y,w,cl).items()})
