from model import *
import sys
P=pd.read_json(W+'events.json');h=pd.read_pickle('held_scored.pkl');m=P[~P.fit&~P.id.isin(h.index)&(P.ef>=0)];print('held-out without usable radar',m.ef.value_counts().to_dict())
x=h[(h.ef>=3)&(h.hi<=1)];print('EF3+ called weak',x[['ef','day','state','km','v4b','top','n']].round(1).to_string())
s=pd.read_pickle('sweeps_fit.pkl');t0=P.set_index('id').path.map(lambda p:p[0][0]);s['rel']=s.t-s.id.map(t0)
orig=pd.read_pickle
for nm,q in {'all scans':s.rel>-1e9,'first 6 min only':s.rel<=360}.items():
    z=s[q];pd.read_pickle=lambda f,_z=z:_z if 'sweeps' in f else orig(f);F=table('fit');pd.read_pickle=orig;F=F[F.ef>=0];y,w=F.c.values,F.w.values
    p=oof(F,SETS['all'],reps=2);c=np.bincount(y,w,5)/w.sum();o=score(p,*rng(p,.25,.06),y,w,c);print(nm,len(F),{k:round(float(v),3) for k,v in o.items()})
