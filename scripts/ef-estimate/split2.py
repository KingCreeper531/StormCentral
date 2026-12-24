# New judging set: whole storm days, chosen from the list alone. Days linked by one tornado group stay together.
import hashlib,glob,json
src=open('datpick.py').read().split("print(n,'groups'")[0];exec(src)
from scipy.sparse import coo_matrix;from scipy.sparse.csgraph import connected_components
d['day']=d.date.dt.strftime('%Y-%m-%d');days=sorted(d.day.unique());ix={x:i for i,x in enumerate(days)};a=d.day.map(ix).values;g=d.g.values
n,l=connected_components(coo_matrix((np.ones(len(d)),(a,len(days)+g)),shape=(len(days)+g.max()+1,)*2),directed=False);d['comp']=l[a]
first=d.groupby('comp').day.min();h=first.map(lambda x:int(hashlib.sha256(('judge2|'+x).encode()).hexdigest()[:8],16)/2**32);d['judge']=d.comp.map(h<.3)
used=set(pd.read_pickle('dat/pick.pkl').objectid)|{int(o) for f in glob.glob('dat/three*.pkl')+glob.glob('dat/ten*.pkl') for o in pd.read_pickle(f).objectid}
d['old_closed']=~d.fit&d.g.isin(set(d.g[d.objectid.isin(used)]))   # tornado groups of the first held-out set: neither trained on nor judged again
print('comps',n and d.comp.nunique(),'largest days',d.groupby('comp').day.nunique().sort_values().tail(3).tolist())
o=d[~d.old_closed];print(o.groupby(['judge','c']).agg(points=('c','size'),groups=('g','nunique'),days=('day','nunique')).unstack(0));assert not set(o[o.judge].day)&set(o[~o.judge].day)
if __import__('sys').argv[1:]==['write']:
    open('judging-days.txt','w').write('\n'.join(sorted(d[d.judge].day.unique()))+'\n');d.to_pickle('dat/split2.pkl')
