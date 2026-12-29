import sys; sys.path.insert(0,'in'); from rec import *; import itertools
z=np.load('in/open.npz'); F,O=z['F'],z['O']; LS=np.where(~KA)[0]; RU=range(22,F.shape[1]) # from 19 October on, so the memory has filled
def t(name,**k):
    o=[]
    for v in(0,1):
        X=recipe(F,O,v,**k); s=score(X,F,O,v,LS,(1,3,5,7),RU); o.append(s['gain'])
    print(f'{name:60s} highs {o[0]:5.1f} lows {o[1]:5.1f} sum {sum(o):5.1f}',flush=True); return sum(o)
base=dict()
print('learning stations, each without its own measurements, open days'); t('start')
for k,vs in dict(tau=[10,40],prior=[1,8],L=[150,500,800],dz=[400,1000],c=[.3,.1,3],back=[.7,0.],weights=['equal']).items():
    for x in vs: t(f'{k}={x}',**{k:x})
for m in((0,),(0,1),(0,3),(0,1,3),(0,1,2),(1,3)): t(f'members {m}',members=m)
