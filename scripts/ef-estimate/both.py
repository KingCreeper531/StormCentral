import sys,zipfile;from pmodel import *;import model as M
from scipy.spatial import cKDTree
mode=sys.argv[1]
three=pd.concat([pd.read_pickle(f'dat/three{i}.pkl') for i in(0,1)])
RF=M.table('fit');RH=M.table('hold');R=pd.concat([RF.assign(fit=True),RH.assign(fit=False)]);R=R[R.ef>=0]
held=set(pd.read_json('events.json').query('~fit').day)
s=pd.read_pickle('dat/pick.pkl')
def emb(names,suffix=''):
    X=None
    for n in names:
        z=[np.load(f) for f in sorted(glob.glob(f'dat/emb_{n}_*.npz')+glob.glob(f'dat/new_{n}_*.npz'))];e=pd.DataFrame(normalize(np.concatenate([a['e'] for a in z])),index=np.concatenate([a['ids'] for a in z]));e=e[~e.index.duplicated()];X=e if X is None else X.join(e,rsuffix='c',how='inner')
    return X
E=emb(['dino','clip']);s=s[s.objectid.isin(E.index)]
s['d0']=s.date.dt.strftime('%Y-%m-%d');s['d1']=(s.date-pd.Timedelta(days=1)).dt.strftime('%Y-%m-%d');T=s[~s.d0.isin(held)&~s.d1.isin(held)]
three=three[three.objectid.isin(E.index)&three.id.isin(R.index)];three['fit']=three.id.map(R.fit)
def fitp(t):
    N=pd.read_pickle('dat/meta.pkl').efscale.str[2].astype(int).clip(upper=4).value_counts();w=t.c.map(N/t.c.value_counts()).values;return EF(.0007).fit(E.loc[t.objectid].values,t.c.values,w)
Q=pd.DataFrame(0.,index=three.index,columns=range(5));three=three.reset_index(drop=True);Q=np.zeros((len(three),5))
i=~three.fit.values;Q[i]=fitp(T).predict(E.loc[three.objectid[i]].values)
# fit days: read by a model that hasn't seen photos of that time (blocks of tornado days)
day=three.id.map(R.day);dd=sorted(set(day[three.fit]));bl={x:k%6 for k,x in enumerate(dd)}
for k in range(6):
    j=three.fit.values&(day.map(bl)==k).values;bad={x for x in dd if bl[x]==k};t=T[~T.d0.isin(bad)&~T.d1.isin(bad)];Q[j]=fitp(t).predict(E.loc[three.objectid[j]].values)
c=np.clip(1-np.cumsum(Q,1)[:,:4],1e-4,1-1e-4);lo=np.log(c/(1-c));g=pd.DataFrame(lo).groupby(three.id.values);ph=g.max().add_prefix('mx').join(g.mean().add_prefix('mn'));ph['n']=g.size()
D=R.drop(columns='n').join(ph,how='inner')
t=pd.read_csv(zipfile.ZipFile('tr.zip').open('2012_Gaz_tracts_national.txt'),sep='\t');t.columns=t.columns.str.strip();P=pd.read_json('events.json').set_index('id');mid=np.array([np.array(P.path[i])[:,1:].mean(0) for i in D.index]);k=np.cos(np.radians(38))
D['dens']=-np.log10(t.ALAND.values[cKDTree(np.c_[t.INTPTLAT,t.INTPTLONG*k]).query(np.c_[mid[:,0],mid[:,1]*k])[1]]/1e6)
for f in(True,False):
    z=D.fit==f;pop=R[R.fit==f].groupby('c').w.sum();D.loc[z,'w']=D.c[z].map(pop/D.c[z].value_counts())
old=M.base;pc=[f'mx{i}' for i in range(4)]+[f'mn{i}' for i in range(4)]+['n']
def base(X):b=old(X);b[pc]=X[pc];b['dens']=X.dens;return b
M.base=base;M.SETS.update(radar=M.SETS['all'],photos=pc,photos_area=pc+['dens'],both=M.SETS['all']+pc,both_area=M.SETS['all']+pc+['dens'])
F=D[D.fit];H=D[~D.fit];cl=np.bincount(F.c,F.w,5)/F.w.sum();A,B=.25,.06
if mode=='cv':
    print(len(F),np.bincount(F.c),'photos per tornado',F.n.mean())
    for n in('radar','photos','photos_area','both','both_area'):
        p=(M.oof(F,M.SETS[n],C=.03,reps=2)+M.oof(F,M.SETS[n],True,reps=2))/2;print(n,{k:round(float(v),3) for k,v in score(p,*rng(p,A,B),F.c.values,F.w.values,cl).items()},flush=True)
else:
    n0=sys.argv[2];O={}
    for n in('radar','photos',n0):O[n]=sum(M.Ord(M.SETS[n],.03,gb).fit(F,F.c.values,F.w.values).predict(H) for gb in(False,True))/2
    y=H.c.values;w=H.w.values;days=H.day.values;u=np.unique(days);ix={x:np.where(days==x)[0] for x in u}
    def S(i):
        o={n:score(p[i],*rng(p[i],A,B),y[i],w[i],cl) for n,p in O.items()};a=lambda n:np.average(rps(O[n][i],y[i]),weights=w[i])
        r=dict(o[n0]);r.update(over_radar=1-a(n0)/a('radar'),over_photos=1-a(n0)/a('photos'),radar_two=o['radar']['two_gain'],photos_two=o['photos']['two_gain'],radar_rpss=o['radar']['rpss_clim'],photos_rpss=o['photos']['rpss_clim']);return r
    G=np.random.default_rng(0);b=pd.DataFrame([S(np.concatenate([ix[x] for x in G.choice(u,len(u))])) for _ in range(500)]).quantile([.025,.975])
    print('HELD OUT',n0,len(H),'tornadoes',len(u),'days',np.bincount(H.ef))
    for k,v in S(np.arange(len(H))).items():print(f'  {k:14s}{v:7.3f} [{b[k].iloc[0]:.3f}, {b[k].iloc[1]:.3f}]')
    l,h=rng(O[n0],A,B);q=pd.Series([f'{a}-{b}' for a,b in zip(l,h)],index=H.index);print(pd.crosstab(q,H.ef));print((H.w.groupby(q).sum()/H.w.sum()).round(3).to_dict())
    print('photos only: EF3+ topped at EF1',np.mean(rng(O['photos'],A,B)[1][y>=3]<=1))
