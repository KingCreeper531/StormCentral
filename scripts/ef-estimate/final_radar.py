# Scores the held-out days once. The choices come from frozen.json, made on the fit days.
from model import *
import json,sys
Z=json.load(open('frozen.json'));F=table('fit');F=F[F.ef>=0];H=table('hold');U=H[H.ef<0];H=H[H.ef>=0]
def pred(X):
    p=0
    for c,g in Z['models']:p=p+Ord(SETS[c],Z['C'],bool(g)).fit(F,F.c.values,F.w.values).predict(X)/len(Z['models'])
    return p
clim=np.bincount(F.c,F.w,5)/F.w.sum();p=pred(H);pd_=Ord(SETS['distance']).fit(F,F.c.values,F.w.values).predict(H)
H['lo'],H['hi']=rng(p,Z['a'],Z['b']);H[[f'p{k}' for k in range(5)]]=p;H[[f'd{k}' for k in range(5)]]=pd_;H.to_pickle('held_scored.pkl')
def S(X):return score(X[[f'p{k}' for k in range(5)]].values,X.lo.values,X.hi.values,X.c.values,X.w.values,clim,X[[f'd{k}' for k in range(5)]].values)
def boot(X,n=1000):
    g=[x for _,x in X.groupby('day')];r=np.random.default_rng(0);o=[S(pd.concat([g[i] for i in r.integers(0,len(g),len(g))])) for _ in range(n)];o=pd.DataFrame(o);return o.quantile([.025,.975])
for n,X in {'ALL <=160':H,'SECONDARY <=100':H[H.km<=100],'0-60':H[H.km<=60],'60-100':H[(H.km>60)&(H.km<=100)],'100-160+':H[H.km>100]}.items():
    s=S(X);b=boot(X,1000 if 'A' in n[:3] or 'SEC' in n else 300);print('\n==',n,'tornadoes',len(X),'days',X.day.nunique(),'by EF',np.bincount(X.c,minlength=5))
    for k,v in s.items():print(f'  {k:14s}{v:7.3f}  [{b[k].iloc[0]:.3f}, {b[k].iloc[1]:.3f}]')
A=lambda m:(np.average(m,weights=H.w))
print('\nranges given, natural share / official rating inside the row:');H['rng']=H.lo.astype(str)+'-'+H.hi.astype(str)
t=H.groupby(['rng','c']).w.sum().unstack(fill_value=0);t=t.assign(share=t.sum(1)/t.values.sum());t.iloc[:,:5]=t.iloc[:,:5].div(t.iloc[:,:5].sum(1),axis=0);print(t.round(3));print(pd.crosstab(H.rng,H.ef))
for w in(('always EF0-EF2',0,2),):print(w,'right',A((H.c>=w[1])&(H.c<=w[2])),'EF3+ inside 0')
if len(U):l,h=rng(pred(U),Z['a'],Z['b']);print('EFU given ranges',pd.Series([f'{a}-{b}' for a,b in zip(l,h)]).value_counts().to_dict())
