import sys;from pmodel import *
names=sys.argv[1].split('+');d,X=data(names);i=d.fit.values;d=d[i].reset_index(drop=True);X=X[i];y=d.c.values;w=d.w.values;cl=np.bincount(y,w,5)/w.sum()
for C in(.0003,.001,.005):
    p=np.zeros((len(d),5));q=np.empty(len(d),object);h=np.zeros(len(d));b0=np.zeros(len(d))
    for a,b in folds(d):
        p[b]=EF(C).fit(X[a],y[a],w[a]).predict(X[b]);m=make_pipeline(StandardScaler(),LogisticRegression(C=C,max_iter=300,class_weight='balanced')).fit(X[a],d.kind.values[a]);q[b]=m.predict(X[b]);h[b],b0[b]=dod_known(d,X,a,b,1/C)
    s=score(p,*rng(p,.25,.06),y,w,cl);r=recall(d.kind.values,q);ok=lambda z:np.average(abs(z-d.dod)<=1,weights=w)
    print(names,C,len(d),{k:round(float(v),3) for k,v in s.items()},'kind recall',round(np.mean(list(r.values())),3),r,'dod+-1',round(ok(h),3),'usual',round(ok(b0),3),flush=True)
