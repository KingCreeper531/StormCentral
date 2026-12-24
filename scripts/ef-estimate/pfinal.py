from pmodel import *
C=.0007;A,B=.25,.06
d,X=data(['dino','clip']);f=d.fit.values;F=d[f].reset_index(drop=True);H=d[~f].reset_index(drop=True);XF,XH=X[f],X[~f];y=F.c.values;w=F.w.values;cl=np.bincount(y,w,5)/w.sum()
assert not set(F.g)&set(H.g)
p=EF(C).fit(XF,y,w).predict(XH);H['lo'],H['hi']=rng(p,A,B);P=[f'p{k}' for k in range(5)];H[P]=p
H['kp']=make_pipeline(StandardScaler(),LogisticRegression(C=C,max_iter=300,class_weight='balanced')).fit(XF,F.kind.values).predict(XH)
a=np.arange(len(F));Z=pd.concat([F,H],ignore_index=True);H['dp'],H['db']=dod_known(Z,np.vstack([XF,XH]),a,len(F)+np.arange(len(H)),1/C);H.to_pickle('dat/held_scored.pkl')
def S(h):
    o=score(h[P].values,h.lo.values,h.hi.values,h.c.values,h.w.values,cl);r=recall(h.kind.values,h.kp.values);o['kind']=np.mean(list(r.values()));k=lambda z:np.average(abs(z-h.dod)<=1,weights=h.w);o['dod1']=k(h.dp);o['dod_gain']=k(h.dp)-k(h.db);return o
g=[x for _,x in H.groupby('g')];R=np.random.default_rng(0);b=pd.DataFrame([S(pd.concat([g[i] for i in R.integers(0,len(g),len(g))])) for _ in range(300)]).quantile([.025,.975])
print('photos',len(H),'tornadoes',len(g),np.bincount(H.c),'tornadoes with EF3+ points',H[H.c>=3].g.nunique())
for k,v in S(H).items():print(f'  {k:14s}{v:7.3f} [{b[k].iloc[0]:.3f}, {b[k].iloc[1]:.3f}]')
print(recall(H.kind.values,H.kp.values));H['rng']=H.lo.astype(str)+'-'+H.hi.astype(str);print(pd.crosstab(H.rng,H.c));print((H.groupby('rng').w.sum()/H.w.sum()).round(3).to_dict())
for k,h in H.groupby('kind'):print(k,len(h),{a:round(float(v),3) for a,v in S(h).items() if a in('right','dumb','width','strong_weak','two_gain')})
