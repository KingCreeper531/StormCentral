import pandas as pd,numpy as np,hashlib
from scipy.spatial import cKDTree
d=pd.read_pickle('dat/meta.pkl');d['date']=pd.to_datetime(d.stormdate,unit='ms').dt.floor('D');d=d[(d.date>='2008')&~d.others&~d.casualty_words&(d.damage_txt!='Null')&d.damage_txt.notna()&d.lat.between(17,60)&d.lon.between(-160,-60)&(d.dod>0)].reset_index(drop=True)
day=(d.date-pd.Timestamp('2008')).dt.days.values
# km coordinates; a day apart counts as 0 km, two days as far
x=np.column_stack([d.lon*111.2*np.cos(np.radians(38)),d.lat*111.2,day*9.9]);par=np.arange(len(d))
from scipy.sparse import coo_matrix;from scipy.sparse.csgraph import connected_components
u=np.unique(np.column_stack([np.round(x[:,:2]),day]),axis=0,return_inverse=True);k=u[0];inv=u[1].ravel()
t=cKDTree(k*[1,1,14.9]);p=t.query_pairs(21.2,output_type='ndarray');p=p[(np.hypot(*(k[p[:,0],:2]-k[p[:,1],:2]).T)<=15)&(abs(k[p[:,0],2]-k[p[:,1],2])<=1)]
n,l=connected_components(coo_matrix((np.ones(len(p)),(p[:,0],p[:,1])),shape=(len(k),)*2));d['g']=l[inv]
def kind(s):
    if 'Trees' in s:return'tree'
    if 'Residences' in s:return'house'
    if 'Manufactured' in s:return'mobile home'
    if 'Farm' in s:return'farm building'
    if any(z in s for z in('Transmission','Poles','Towers')):return'pole'
    if s.startswith('Other'):return'other'
    return'other building'
d['kind']=d.damage_txt.map(kind);d['c']=d.efscale.str[2].astype(int).clip(upper=4)
d['fit']=d.g.map(lambda g:int(hashlib.sha256(f'{d.date.iloc[0]}|{g}'.encode()).hexdigest()[:8],16)/2**32<.6)
print(n,'groups',d.groupby('c').g.nunique(),d.groupby('g').size().describe())
r=d.sample(frac=1,random_state=3);r=r[r.groupby(['g','c']).cumcount()<25];cap={0:1500,1:1700,2:1700,3:1500,4:900}
s=pd.concat([x.head(cap[c]) for c,x in r.groupby('c')]);N=d.c.value_counts();s['w']=s.c.map(N/s.c.value_counts())
# within a rating, big tornadoes were capped: fine for the mix of ratings, noted
s.to_pickle('dat/pick.pkl');print(len(s),s.groupby(['fit','c']).size().unstack(),s.groupby(['fit','c']).g.nunique().unstack(),s.kind.value_counts())
